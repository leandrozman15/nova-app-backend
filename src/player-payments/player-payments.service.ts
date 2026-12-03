import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';

import { EmailNotificationsService } from '../email/email-notifications.service';
import { InvoicingService } from '../invoicing/invoicing.service';
import { PrismaService } from '../prisma/prisma.service';
import { autoDebitOf } from './auto-debit';
import { CreatePlayerPaymentDto } from './dto/create-player-payment.dto';
import { UpdatePlayerPaymentDto } from './dto/update-player-payment.dto';
import {
  LATE_FEE_CLUB_SELECT,
  computeLateFee,
  lateFeeConfigOf,
} from './late-fee';
import {
  feeReference,
  feeTreasuryEntry,
  type FeeForTreasury,
} from './fee-treasury';

/** El vencimiento se guarda al mediodía UTC para que no cambie de día según la zona horaria. */
export function toDueDate(value?: string): Date | undefined {
  return value ? new Date(`${value}T12:00:00.000Z`) : undefined;
}

@Injectable()
export class PlayerPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly emails?: EmailNotificationsService,
    @Optional() private readonly invoicing?: InvoicingService,
  ) {}

  async list(
    companyId: string,
    filters?: {
      clubId?: string;
      playerId?: string;
      skip?: number;
      take?: number;
      withMeta?: boolean;
    },
  ) {
    const where = {
      companyId,
      ...(filters?.clubId ? { clubId: filters.clubId } : {}),
      ...(filters?.playerId ? { playerId: filters.playerId } : {}),
    };

    const baseQuery = {
      where,
      include: {
        club: { select: { id: true, name: true } },
        player: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            photoUrl: true,
            clubId: true,
            teamId: true,
            active: true,
          },
        },
      },
      orderBy: [
        { year: 'desc' as const },
        { month: 'desc' as const },
        { createdAt: 'desc' as const },
      ],
      skip: filters?.skip,
      take: filters?.take,
    };

    if (!filters?.withMeta) {
      return this.withLateFee(
        await this.prisma.playerPayment.findMany(baseQuery),
      );
    }

    const [rows, total] = await Promise.all([
      this.prisma.playerPayment.findMany(baseQuery),
      this.prisma.playerPayment.count({ where }),
    ]);

    const items = await this.withLateFee(rows);
    const offset = filters?.skip ?? 0;
    const limit = filters?.take ?? null;
    const hasMore = filters?.take ? offset + items.length < total : false;

    return {
      items,
      meta: {
        total,
        offset,
        limit,
        hasMore,
      },
    };
  }

  /** Agrega `lateFee` (intereses de hoy) a las cuotas sin cobrar, según la configuración de su club. */
  async withLateFee<
    T extends {
      clubId: string;
      amount: unknown;
      month: number;
      year: number;
      dueDate?: Date | null;
      status: string;
    },
  >(rows: (T & { playerId?: string })[]) {
    const debit = await this.autoDebitByPlayer(rows.map((r) => r.playerId));
    const clubIds = [
      ...new Set(rows.filter((r) => r.status !== 'paid').map((r) => r.clubId)),
    ];
    const clubs = clubIds.length
      ? await this.prisma.club.findMany({
          where: { id: { in: clubIds } },
          select: { id: true, ...LATE_FEE_CLUB_SELECT },
        })
      : [];
    const byClub = new Map(clubs.map((c) => [c.id, c]));
    return rows.map((r0) => {
      const r = {
        ...r0,
        autoDebit: r0.playerId ? (debit.get(r0.playerId) ?? null) : null,
      };
      const club = byClub.get(r.clubId);
      if (r.status === 'paid' || !club) return { ...r, lateFee: null };
      const lf = computeLateFee(
        {
          amount: Number(r.amount),
          month: r.month,
          year: r.year,
          dueDate: r.dueDate,
        },
        lateFeeConfigOf(club),
        new Date(),
        club.timezone,
      );
      return { ...r, lateFee: lf.amount > 0 ? lf : null };
    });
  }

  /** Adhesión al débito automático de los atletas de una lista de cuotas (solo las activas). */
  async autoDebitByPlayer(playerIds: (string | undefined)[]) {
    const ids = [...new Set(playerIds.filter((v): v is string => Boolean(v)))];
    if (!ids.length) return new Map<string, ReturnType<typeof autoDebitOf>>();
    const rows = await this.prisma.player.findMany({
      where: { id: { in: ids }, autoDebit: { path: ['active'], equals: true } },
      select: { id: true, autoDebit: true },
    });
    return new Map(rows.map((r) => [r.id, autoDebitOf(r.autoDebit)]));
  }

  async getById(companyId: string, id: string) {
    const payment = await this.prisma.playerPayment.findFirst({
      where: { companyId, id },
      include: {
        club: true,
        player: true,
      },
    });

    if (!payment) {
      throw new NotFoundException('Player payment not found');
    }

    return payment;
  }

  async create(companyId: string, dto: CreatePlayerPaymentDto) {
    await this.ensurePlayer(companyId, dto.playerId, dto.clubId);

    const paymentDate = dto.status === 'paid' ? new Date() : null;

    const created = await this.prisma.playerPayment.create({
      data: {
        companyId,
        clubId: dto.clubId,
        playerId: dto.playerId,
        month: dto.month,
        year: dto.year,
        amount: dto.amount,
        status: dto.status ?? PaymentStatus.paid,
        paymentMethod: dto.paymentMethod,
        paymentDate,
        dueDate: toDueDate(dto.dueDate),
      },
      include: {
        club: true,
        player: true,
      },
    });
    await this.syncTreasury(created);
    if (created.status === PaymentStatus.paid) {
      void this.emails?.notifyReceipt(created.id);
      void this.invoicing?.issueForPayment(created.id);
    }
    return created;
  }

  /// Antigüedad de saldos de las cuotas de socios (cuentas por cobrar): agrupa lo pendiente
  /// en baldes de días de atraso, con el detalle por socio — el espejo de la antigüedad de
  /// saldos de proveedores, pero del lado de lo que el club tiene que cobrar.
  async receivablesAging(companyId: string, clubId: string) {
    const BUCKETS = [
      { label: '0-30', min: 0, max: 30 },
      { label: '31-60', min: 31, max: 60 },
      { label: '61-90', min: 61, max: 90 },
      { label: '90+', min: 91, max: Infinity },
    ] as const;

    const rows = await this.prisma.playerPayment.findMany({
      where: { companyId, clubId, status: { not: 'paid' } },
      include: { player: { select: { firstName: true, lastName: true } } },
    });

    const now = Date.now();
    const totals: Record<string, number> = Object.fromEntries(BUCKETS.map((b) => [b.label, 0]));
    const byPlayer = new Map<string, { playerName: string; buckets: Record<string, number>; total: number }>();
    let grandTotal = 0;

    for (const r of rows) {
      const pending = Number(r.amount);
      if (pending <= 0) continue;
      const impliedDue = r.dueDate ?? new Date(r.year, r.month, 0, 12);
      const daysOverdue = Math.max(0, Math.floor((now - impliedDue.getTime()) / (1000 * 60 * 60 * 24)));
      const bucket = BUCKETS.find((b) => daysOverdue >= b.min && daysOverdue <= b.max) ?? BUCKETS[0];

      totals[bucket.label] += pending;
      grandTotal += pending;

      const playerName = [r.player?.lastName, r.player?.firstName].filter(Boolean).join(', ') || 'Socio sin nombre';
      const entry = byPlayer.get(r.playerId) ?? {
        playerName,
        buckets: Object.fromEntries(BUCKETS.map((b) => [b.label, 0])),
        total: 0,
      };
      entry.buckets[bucket.label] += pending;
      entry.total += pending;
      byPlayer.set(r.playerId, entry);
    }

    return {
      buckets: BUCKETS.map((b) => b.label),
      totals,
      grandTotal,
      byPlayer: Array.from(byPlayer.values()).sort((a, b) => b.total - a.total),
    };
  }

  async update(companyId: string, id: string, dto: UpdatePlayerPaymentDto) {
    const current = await this.getById(companyId, id);
    const nextStatus = dto.status;
    const paymentDate = nextStatus
      ? nextStatus === PaymentStatus.paid
        ? dto.paymentDate
          ? new Date(`${dto.paymentDate}T12:00:00.000Z`)
          : (current.paymentDate ?? new Date())
        : null
      : undefined;

    const updated = await this.prisma.playerPayment.update({
      where: { id },
      data: {
        month: dto.month,
        year: dto.year,
        amount: dto.amount,
        status: nextStatus,
        paymentMethod: dto.paymentMethod,
        paymentDate,
        dueDate: toDueDate(dto.dueDate),
        // Los intereses solo valen en una cuota cobrada; al volver a pendiente se limpian.
        lateFeeAmount:
          nextStatus === PaymentStatus.paid
            ? dto.lateFeeAmount
            : nextStatus
              ? null
              : undefined,
      },
      include: {
        club: true,
        player: true,
      },
    });
    await this.syncTreasury(updated);
    if (
      nextStatus === PaymentStatus.paid &&
      current.status !== PaymentStatus.paid
    ) {
      void this.emails?.notifyReceipt(updated.id);
      void this.invoicing?.issueForPayment(updated.id);
    }
    return updated;
  }

  /**
   * Deja la caja igual que la cuota: cobrada → un ingreso fee:<id> (con el monto
   * y la fecha actuales); pendiente o anulada → sin ingreso.
   */
  private async syncTreasury(fee: FeeForTreasury) {
    const reference = feeReference(fee.id);
    const entry = feeTreasuryEntry(fee);
    if (!entry) {
      await this.prisma.financialTransaction.deleteMany({
        where: { companyId: fee.companyId, reference },
      });
      return;
    }
    const existing = await this.prisma.financialTransaction.findFirst({
      where: { companyId: fee.companyId, reference },
      select: { id: true },
    });
    if (existing) {
      await this.prisma.financialTransaction.update({
        where: { id: existing.id },
        data: {
          amount: entry.amount,
          occurredAt: entry.occurredAt,
          description: entry.description,
        },
      });
      return;
    }
    await this.prisma.financialTransaction.createMany({
      data: [entry],
      skipDuplicates: true,
    });
  }

  private async ensurePlayer(
    companyId: string,
    playerId: string,
    clubId: string,
  ) {
    const player = await this.prisma.player.findFirst({
      where: { companyId, id: playerId, clubId },
      select: { id: true },
    });

    if (!player) {
      throw new NotFoundException('Player not found');
    }
  }
}
