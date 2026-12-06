import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { AuditActor } from '../platform/audit.service';
import { AuditService } from '../platform/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AssignClubDto,
  CreateSalesAgentDto,
  ListCommissionsDto,
  MarkCommissionsDto,
  UpdateSalesAgentDto,
} from './dto/sales-agent.dto';

function num(value: unknown): number {
  return value === null || value === undefined ? 0 : Number(value);
}

function slugCode(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 16);
  return base || 'VENDEDOR';
}

const AGENT_SELECT = {
  id: true,
  code: true,
  name: true,
  email: true,
  phone: true,
  city: true,
  province: true,
  status: true,
  clubCommissionPct: true,
  schoolCommissionPct: true,
  notes: true,
  deactivatedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class SalesAgentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async uniqueCode(base: string): Promise<string> {
    let candidate = base;
    let attempt = 0;
    // Pocas instituciones usan este flujo: un loop corto alcanza y es simple de leer.
    while (
      await this.prisma.salesAgent.findUnique({ where: { code: candidate } })
    ) {
      attempt += 1;
      candidate = `${base}-${attempt + 1}`;
      if (attempt > 50)
        throw new ConflictException('No se pudo generar un código único');
    }
    return candidate;
  }

  /** Lista de vendedores con el tamaño de su cartera y lo pendiente de liquidar. */
  async list() {
    const [agents, clubCounts, pending, paidTotal] = await Promise.all([
      this.prisma.salesAgent.findMany({
        select: AGENT_SELECT,
        orderBy: [{ status: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.club.groupBy({
        by: ['salesAgentId'],
        where: { salesAgentId: { not: null } },
        _count: { _all: true },
      }),
      this.prisma.salesCommission.groupBy({
        by: ['agentId'],
        where: { status: 'PENDING' },
        _sum: { amount: true },
      }),
      this.prisma.salesCommission.groupBy({
        by: ['agentId'],
        where: { status: 'PAID' },
        _sum: { amount: true },
      }),
    ]);
    const clubsOf = new Map(
      clubCounts.map((c) => [c.salesAgentId, c._count._all]),
    );
    const pendingOf = new Map(
      pending.map((p) => [p.agentId, num(p._sum.amount)]),
    );
    const paidOf = new Map(
      paidTotal.map((p) => [p.agentId, num(p._sum.amount)]),
    );
    return agents.map((agent) => ({
      ...agent,
      clubCommissionPct: num(agent.clubCommissionPct),
      schoolCommissionPct: num(agent.schoolCommissionPct),
      carteraCount: clubsOf.get(agent.id) ?? 0,
      pendingAmount: pendingOf.get(agent.id) ?? 0,
      paidAmount: paidOf.get(agent.id) ?? 0,
    }));
  }

  /** Detalle de un vendedor: datos, cartera (clubes), comisiones recientes y bonos de referido. */
  async detail(id: string) {
    const agent = await this.prisma.salesAgent.findUnique({
      where: { id },
      select: AGENT_SELECT,
    });
    if (!agent) throw new NotFoundException('Vendedor no encontrado');

    const [clubs, commissions, bonuses] = await Promise.all([
      this.prisma.club.findMany({
        where: { salesAgentId: id },
        select: {
          id: true,
          name: true,
          city: true,
          subscription: { select: { status: true } },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.salesCommission.findMany({
        where: { agentId: id },
        select: {
          id: true,
          clubId: true,
          club: { select: { name: true } },
          period: true,
          invoiceAmount: true,
          ratePct: true,
          amount: true,
          status: true,
          paidAt: true,
          paymentRef: true,
          createdAt: true,
        },
        orderBy: [{ period: 'desc' }, { createdAt: 'desc' }],
        take: 200,
      }),
      this.prisma.salesReferralBonus.findMany({
        where: { agentId: id },
        select: {
          id: true,
          status: true,
          appliedAt: true,
          createdAt: true,
          referringClub: { select: { id: true, name: true } },
          referredClub: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      ...agent,
      clubCommissionPct: num(agent.clubCommissionPct),
      schoolCommissionPct: num(agent.schoolCommissionPct),
      clubs,
      commissions: commissions.map((c) => ({
        ...c,
        invoiceAmount: num(c.invoiceAmount),
        ratePct: num(c.ratePct),
        amount: num(c.amount),
        clubName: c.club.name,
        club: undefined,
      })),
      bonuses,
    };
  }

  async create(actor: AuditActor, dto: CreateSalesAgentDto) {
    const code = dto.code
      ? dto.code.toUpperCase()
      : await this.uniqueCode(slugCode(dto.name));
    if (dto.code) {
      const taken = await this.prisma.salesAgent.findUnique({
        where: { code },
      });
      if (taken)
        throw new ConflictException('Ese código de vendedor ya está en uso');
    }
    const agent = await this.prisma.salesAgent.create({
      data: {
        code,
        name: dto.name,
        email: dto.email ?? null,
        phone: dto.phone ?? null,
        city: dto.city ?? null,
        province: dto.province ?? null,
        clubCommissionPct: dto.clubCommissionPct ?? 40,
        schoolCommissionPct: dto.schoolCommissionPct ?? 35,
        notes: dto.notes ?? null,
      },
      select: AGENT_SELECT,
    });
    await this.audit.record(
      actor,
      'sales_agent.create',
      { type: 'SalesAgent', id: agent.id },
      { after: agent },
    );
    return {
      ...agent,
      clubCommissionPct: num(agent.clubCommissionPct),
      schoolCommissionPct: num(agent.schoolCommissionPct),
    };
  }

  async update(actor: AuditActor, id: string, dto: UpdateSalesAgentDto) {
    const before = await this.prisma.salesAgent.findUnique({
      where: { id },
      select: AGENT_SELECT,
    });
    if (!before) throw new NotFoundException('Vendedor no encontrado');

    const wasActive = before.status === 'ACTIVE';
    const willBeActive = dto.status ? dto.status === 'ACTIVE' : wasActive;

    const agent = await this.prisma.salesAgent.update({
      where: { id },
      data: {
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        city: dto.city,
        province: dto.province,
        status: dto.status,
        clubCommissionPct: dto.clubCommissionPct,
        schoolCommissionPct: dto.schoolCommissionPct,
        notes: dto.notes,
        deactivatedAt:
          wasActive && !willBeActive
            ? new Date()
            : willBeActive
              ? null
              : undefined,
      },
      select: AGENT_SELECT,
    });
    await this.audit.record(
      actor,
      'sales_agent.update',
      { type: 'SalesAgent', id },
      { before, after: agent },
    );
    return {
      ...agent,
      clubCommissionPct: num(agent.clubCommissionPct),
      schoolCommissionPct: num(agent.schoolCommissionPct),
    };
  }

  /** Clubes sin vendedor asignado (para el selector de "sumar a la cartera"). */
  async unassignedClubs() {
    return this.prisma.club.findMany({
      where: { salesAgentId: null },
      select: { id: true, name: true, city: true },
      orderBy: { name: 'asc' },
    });
  }

  /** Suma un club a la cartera del vendedor; opcionalmente registra el bono de referido. */
  async assignClub(actor: AuditActor, agentId: string, dto: AssignClubDto) {
    const agent = await this.prisma.salesAgent.findUnique({
      where: { id: agentId },
    });
    if (!agent) throw new NotFoundException('Vendedor no encontrado');
    const club = await this.prisma.club.findUnique({
      where: { id: dto.clubId },
    });
    if (!club) throw new NotFoundException('Club no encontrado');
    if (club.salesAgentId && club.salesAgentId !== agentId) {
      throw new BadRequestException(
        'Ese club ya pertenece a la cartera de otro vendedor',
      );
    }

    let referringClub: { id: string; salesAgentId: string | null } | null =
      null;
    if (dto.referredByClubId) {
      if (dto.referredByClubId === dto.clubId) {
        throw new BadRequestException(
          'Un club no puede haberse referido a sí mismo',
        );
      }
      referringClub = await this.prisma.club.findUnique({
        where: { id: dto.referredByClubId },
        select: { id: true, salesAgentId: true },
      });
      if (!referringClub)
        throw new NotFoundException('El club que refiere no existe');
      if (referringClub.salesAgentId !== agentId) {
        throw new BadRequestException(
          'El club que refiere no es de la cartera de este vendedor',
        );
      }
    }

    await this.prisma.club.update({
      where: { id: dto.clubId },
      data: { salesAgentId: agentId },
    });

    if (referringClub) {
      await this.prisma.salesReferralBonus.upsert({
        where: {
          referringClubId_referredClubId: {
            referringClubId: referringClub.id,
            referredClubId: dto.clubId,
          },
        },
        create: {
          agentId,
          referringClubId: referringClub.id,
          referredClubId: dto.clubId,
        },
        update: {},
      });
    }

    await this.audit.record(
      actor,
      'sales_agent.assign_club',
      { type: 'SalesAgent', id: agentId },
      {
        after: {
          clubId: dto.clubId,
          referredByClubId: dto.referredByClubId ?? null,
        },
      },
    );
    return this.detail(agentId);
  }

  async unassignClub(actor: AuditActor, agentId: string, clubId: string) {
    const club = await this.prisma.club.findUnique({ where: { id: clubId } });
    if (!club || club.salesAgentId !== agentId) {
      throw new NotFoundException(
        'Ese club no está en la cartera de este vendedor',
      );
    }
    await this.prisma.club.update({
      where: { id: clubId },
      data: { salesAgentId: null },
    });
    await this.audit.record(
      actor,
      'sales_agent.unassign_club',
      { type: 'SalesAgent', id: agentId },
      { after: { clubId } },
    );
    return this.detail(agentId);
  }

  async listCommissions(query: ListCommissionsDto) {
    const rows = await this.prisma.salesCommission.findMany({
      where: {
        ...(query.agentId && { agentId: query.agentId }),
        ...(query.period && { period: query.period }),
        ...(query.status && { status: query.status }),
      },
      select: {
        id: true,
        agentId: true,
        agent: { select: { name: true, code: true } },
        clubId: true,
        club: { select: { name: true } },
        period: true,
        invoiceAmount: true,
        ratePct: true,
        amount: true,
        status: true,
        paidAt: true,
        paymentRef: true,
        createdAt: true,
      },
      orderBy: [{ period: 'desc' }, { createdAt: 'desc' }],
      take: 1000,
    });
    return rows.map((r) => ({
      ...r,
      invoiceAmount: num(r.invoiceAmount),
      ratePct: num(r.ratePct),
      amount: num(r.amount),
      agentName: r.agent.name,
      agentCode: r.agent.code,
      clubName: r.club.name,
      agent: undefined,
      club: undefined,
    }));
  }

  /** Liquidar (o anular) en bloque: lo usa el admin cuando ya transfirió las comisiones del mes. */
  async markCommissions(actor: AuditActor, dto: MarkCommissionsDto) {
    if (!dto.ids.length)
      throw new BadRequestException('No se indicaron comisiones');
    const result = await this.prisma.salesCommission.updateMany({
      where: { id: { in: dto.ids }, status: 'PENDING' },
      data: {
        status: dto.status,
        paidAt: dto.status === 'PAID' ? new Date() : null,
        paymentRef: dto.paymentRef ?? null,
      },
    });
    await this.audit.record(
      actor,
      `sales_commission.${dto.status.toLowerCase()}`,
      { type: 'SalesCommission', id: null },
      {
        after: {
          ids: dto.ids,
          status: dto.status,
          paymentRef: dto.paymentRef ?? null,
        },
      },
    );
    return { updated: result.count };
  }

  async applyReferralBonus(actor: AuditActor, id: string) {
    const bonus = await this.prisma.salesReferralBonus.findUnique({
      where: { id },
    });
    if (!bonus) throw new NotFoundException('Bono de referido no encontrado');
    const updated = await this.prisma.salesReferralBonus.update({
      where: { id },
      data: { status: 'APPLIED', appliedAt: new Date() },
    });
    await this.audit.record(
      actor,
      'sales_referral_bonus.apply',
      { type: 'SalesReferralBonus', id },
      { after: updated },
    );
    return updated;
  }
}
