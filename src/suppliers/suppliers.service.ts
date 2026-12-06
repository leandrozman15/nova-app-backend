import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import {
  CreatePayableDto,
  CreateSupplierDto,
  RegisterPayablePaymentDto,
  UpdateSupplierDto,
} from './dto/suppliers.dto';

const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

/** Antigüedad de saldos: tramos por días de atraso contra el vencimiento. */
const BUCKETS = [
  'Por vencer',
  '1-30 días',
  '31-60 días',
  '61-90 días',
  '+90 días',
] as const;

function bucketOf(dueAt: Date, now: Date): (typeof BUCKETS)[number] {
  const dias = Math.floor((now.getTime() - dueAt.getTime()) / 86400_000);
  if (dias <= 0) return 'Por vencer';
  if (dias <= 30) return '1-30 días';
  if (dias <= 60) return '31-60 días';
  if (dias <= 90) return '61-90 días';
  return '+90 días';
}

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: PrismaService) {}

  private async club(companyId: string, clubId: string) {
    const club = await this.prisma.club.findFirst({
      where: { id: clubId, companyId },
      select: { id: true },
    });
    if (!club) throw new NotFoundException('Club no encontrado');
    return club;
  }

  // ─── Proveedores ───

  async list(companyId: string, clubId: string, includeInactive = false) {
    await this.club(companyId, clubId);
    return this.prisma.supplier.findMany({
      where: {
        companyId,
        clubId,
        ...(includeInactive ? {} : { active: true }),
      },
      orderBy: { name: 'asc' },
    });
  }

  async create(companyId: string, dto: CreateSupplierDto) {
    await this.club(companyId, dto.clubId);
    return this.prisma.supplier.create({
      data: {
        companyId,
        clubId: dto.clubId,
        name: dto.name.trim(),
        taxId: dto.taxId?.trim() || null,
        email: dto.email?.trim() || null,
        phone: dto.phone?.trim() || null,
        address: dto.address?.trim() || null,
        contactName: dto.contactName?.trim() || null,
      },
    });
  }

  async update(companyId: string, id: string, dto: UpdateSupplierDto) {
    const existing = await this.prisma.supplier.findFirst({
      where: { id, companyId },
    });
    if (!existing) throw new NotFoundException('Proveedor no encontrado');
    return this.prisma.supplier.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.taxId !== undefined ? { taxId: dto.taxId.trim() || null } : {}),
        ...(dto.email !== undefined ? { email: dto.email.trim() || null } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
        ...(dto.address !== undefined
          ? { address: dto.address.trim() || null }
          : {}),
        ...(dto.contactName !== undefined
          ? { contactName: dto.contactName.trim() || null }
          : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      },
    });
  }

  // ─── Cuentas por pagar ───

  /** El estado "overdue" no se guarda: se calcula contra el vencimiento al leer. */
  private publicStatus(p: { status: string; dueAt: Date }, now = new Date()) {
    if (p.status !== 'paid' && p.dueAt < now) return 'overdue' as const;
    return p.status;
  }

  private payableInclude = {
    supplier: true,
    costCenter: { select: { id: true, name: true, color: true } },
  } as const;

  async listPayables(companyId: string, clubId: string, status?: string) {
    await this.club(companyId, clubId);
    const rows = await this.prisma.payable.findMany({
      where: { companyId, clubId },
      include: this.payableInclude,
      orderBy: { dueAt: 'asc' },
    });
    const now = new Date();
    const mapped = rows.map((p) => ({
      ...p,
      status: this.publicStatus(p, now),
    }));
    if (!status) return mapped;
    return mapped.filter((p) => p.status === status);
  }

  async createPayable(companyId: string, dto: CreatePayableDto) {
    await this.club(companyId, dto.clubId);
    const supplier = await this.prisma.supplier.findFirst({
      where: { id: dto.supplierId, companyId, clubId: dto.clubId },
    });
    if (!supplier) throw new NotFoundException('Proveedor no encontrado');
    if (dto.costCenterId) {
      const cc = await this.prisma.costCenter.findFirst({
        where: { id: dto.costCenterId, companyId, clubId: dto.clubId },
      });
      if (!cc) throw new NotFoundException('Centro de costo no encontrado');
    }
    const row = await this.prisma.payable.create({
      data: {
        companyId,
        clubId: dto.clubId,
        supplierId: dto.supplierId,
        invoiceNumber: dto.invoiceNumber?.trim() || null,
        amount: dto.amount,
        issuedAt: new Date(dto.issuedAt),
        dueAt: new Date(dto.dueAt),
        costCenterId: dto.costCenterId ?? null,
      },
      include: this.payableInclude,
    });
    return { ...row, status: this.publicStatus(row) };
  }

  /**
   * Registra un pago (total o parcial) de la factura y refleja la salida de
   * plata en Tesorería como un movimiento de gasto.
   */
  async registerPayment(
    companyId: string,
    id: string,
    dto: RegisterPayablePaymentDto,
  ) {
    const p = await this.prisma.payable.findFirst({
      where: { id, companyId },
      include: { supplier: { select: { name: true } } },
    });
    if (!p) throw new NotFoundException('Factura no encontrada');
    if (p.status === 'paid')
      throw new BadRequestException('La factura ya está pagada');
    const saldo = num(p.amount) - num(p.paidAmount);
    if (dto.amount > saldo + 0.009)
      throw new BadRequestException(
        `El pago supera el saldo pendiente ($${saldo.toFixed(2)})`,
      );

    const nuevoPagado = num(p.paidAmount) + dto.amount;
    const pagada = nuevoPagado >= num(p.amount) - 0.009;

    const [row] = await this.prisma.$transaction([
      this.prisma.payable.update({
        where: { id },
        data: {
          paidAmount: nuevoPagado,
          status: pagada ? 'paid' : 'partially_paid',
        },
        include: this.payableInclude,
      }),
      this.prisma.financialTransaction.create({
        data: {
          companyId,
          clubId: p.clubId,
          costCenterId: p.costCenterId,
          type: 'expense',
          category: 'Proveedores',
          amount: dto.amount,
          occurredAt: new Date(),
          description: `Pago a ${p.supplier.name}${p.invoiceNumber ? ` · Fact. ${p.invoiceNumber}` : ''}`,
          reference: `payable:${p.id}`,
        },
      }),
    ]);
    return { ...row, status: this.publicStatus(row) };
  }

  /** Antigüedad de saldos de proveedores: cuánto se debe y hace cuánto venció. */
  async aging(companyId: string, clubId: string) {
    await this.club(companyId, clubId);
    const rows = await this.prisma.payable.findMany({
      where: { companyId, clubId, status: { not: 'paid' } },
      include: { supplier: { select: { name: true } } },
    });
    const now = new Date();
    const totals: Record<string, number> = Object.fromEntries(
      BUCKETS.map((b) => [b, 0]),
    );
    const porProveedor = new Map<
      string,
      { supplierName: string; buckets: Record<string, number>; total: number }
    >();
    let grandTotal = 0;
    for (const p of rows) {
      const saldo = num(p.amount) - num(p.paidAmount);
      if (saldo <= 0) continue;
      const b = bucketOf(p.dueAt, now);
      totals[b] += saldo;
      grandTotal += saldo;
      const fila = porProveedor.get(p.supplierId) ?? {
        supplierName: p.supplier.name,
        buckets: Object.fromEntries(BUCKETS.map((x) => [x, 0])),
        total: 0,
      };
      fila.buckets[b] += saldo;
      fila.total += saldo;
      porProveedor.set(p.supplierId, fila);
    }
    return {
      buckets: [...BUCKETS],
      totals,
      grandTotal,
      bySupplier: [...porProveedor.values()].sort((a, b) => b.total - a.total),
    };
  }
}
