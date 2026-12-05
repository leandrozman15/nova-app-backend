import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { AccountingService } from '../accounting/accounting.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePayableDto, CreateSupplierDto, RegisterPayablePaymentDto, UpdateSupplierDto } from './dto/suppliers.dto';

const AGING_BUCKETS = [
  { label: '0-30', min: 0, max: 30 },
  { label: '31-60', min: 31, max: 60 },
  { label: '61-90', min: 61, max: 90 },
  { label: '90+', min: 91, max: Infinity },
] as const;

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounting: AccountingService,
  ) {}

  private async club(companyId: string, clubId: string) {
    const club = await this.prisma.club.findFirst({ where: { id: clubId, companyId } });
    if (!club) throw new NotFoundException('Club not found');
    return club;
  }

  private async supplier(companyId: string, id: string) {
    const supplier = await this.prisma.supplier.findFirst({ where: { id, companyId } });
    if (!supplier) throw new NotFoundException('Supplier not found');
    return supplier;
  }

  private async payable(companyId: string, id: string) {
    const payable = await this.prisma.payable.findFirst({ where: { id, companyId } });
    if (!payable) throw new NotFoundException('Payable not found');
    return payable;
  }

  // --- Proveedores ---

  async listSuppliers(companyId: string, clubId: string, includeInactive = false) {
    await this.club(companyId, clubId);
    return this.prisma.supplier.findMany({
      where: { companyId, clubId, ...(includeInactive ? {} : { active: true }) },
      orderBy: { name: 'asc' },
    });
  }

  async createSupplier(companyId: string, dto: CreateSupplierDto) {
    await this.club(companyId, dto.clubId);
    const name = dto.name.trim();
    const existing = await this.prisma.supplier.findFirst({ where: { companyId, clubId: dto.clubId, name } });
    if (existing) throw new BadRequestException('Ya existe un proveedor con ese nombre');
    return this.prisma.supplier.create({
      data: {
        companyId,
        clubId: dto.clubId,
        name,
        taxId: dto.taxId,
        email: dto.email,
        phone: dto.phone,
        address: dto.address,
        contactName: dto.contactName,
      },
    });
  }

  async updateSupplier(companyId: string, id: string, dto: UpdateSupplierDto) {
    await this.supplier(companyId, id);
    return this.prisma.supplier.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        taxId: dto.taxId,
        email: dto.email,
        phone: dto.phone,
        address: dto.address,
        contactName: dto.contactName,
        active: dto.active,
      },
    });
  }

  // --- Cuentas por pagar ---

  private async refreshOverdueStatus(companyId: string, clubId: string) {
    await this.prisma.payable.updateMany({
      where: { companyId, clubId, status: 'pending', dueAt: { lt: new Date() } },
      data: { status: 'overdue' },
    });
  }

  async listPayables(companyId: string, clubId: string, status?: string) {
    await this.club(companyId, clubId);
    await this.refreshOverdueStatus(companyId, clubId);
    const where: Prisma.PayableWhereInput = { companyId, clubId };
    if (status) where.status = status as Prisma.PayableWhereInput['status'];
    return this.prisma.payable.findMany({
      where,
      include: { supplier: true, costCenter: { select: { id: true, name: true, color: true } } },
      orderBy: { dueAt: 'asc' },
    });
  }

  async createPayable(companyId: string, dto: CreatePayableDto) {
    await this.club(companyId, dto.clubId);
    const supplier = await this.supplier(companyId, dto.supplierId);
    if (supplier.clubId !== dto.clubId) throw new BadRequestException('El proveedor pertenece a otro club');
    const payable = await this.prisma.payable.create({
      data: {
        companyId,
        clubId: dto.clubId,
        supplierId: dto.supplierId,
        invoiceNumber: dto.invoiceNumber,
        amount: dto.amount,
        issuedAt: new Date(dto.issuedAt),
        dueAt: new Date(dto.dueAt),
        costCenterId: dto.costCenterId,
      },
      include: { supplier: true },
    });
    await this.accounting.postPayableCreated(companyId, payable, supplier.name);
    return payable;
  }

  async registerPayment(companyId: string, id: string, dto: RegisterPayablePaymentDto) {
    const payable = await this.prisma.payable.findFirst({ where: { id, companyId }, include: { supplier: true } });
    if (!payable) throw new NotFoundException('Payable not found');
    const newPaid = Number(payable.paidAmount) + dto.amount;
    if (newPaid > Number(payable.amount) + 0.01) {
      throw new BadRequestException('El pago supera el saldo pendiente de la factura');
    }
    const status = newPaid >= Number(payable.amount) - 0.01 ? 'paid' : 'partially_paid';
    const updated = await this.prisma.payable.update({ where: { id }, data: { paidAmount: newPaid, status } });
    await this.accounting.postPayablePayment(companyId, payable.clubId, id, dto.amount, payable.supplier.name);
    return updated;
  }

  /// Antigüedad de saldos: agrupa lo pendiente de pago (no "paid") en baldes de días de atraso,
  /// con el detalle por proveedor — la vista clásica de un ERP para decidir a quién pagarle primero.
  async agingReport(companyId: string, clubId: string) {
    await this.club(companyId, clubId);
    await this.refreshOverdueStatus(companyId, clubId);
    const payables = await this.prisma.payable.findMany({
      where: { companyId, clubId, status: { not: 'paid' } },
      include: { supplier: true },
    });

    const now = Date.now();
    const bySupplier = new Map<string, { supplierName: string; buckets: Record<string, number>; total: number }>();
    const totals: Record<string, number> = Object.fromEntries(AGING_BUCKETS.map((b) => [b.label, 0]));
    let grandTotal = 0;

    for (const p of payables) {
      const pending = Number(p.amount) - Number(p.paidAmount);
      if (pending <= 0) continue;
      const daysOverdue = Math.max(0, Math.floor((now - p.dueAt.getTime()) / (1000 * 60 * 60 * 24)));
      const bucket = AGING_BUCKETS.find((b) => daysOverdue >= b.min && daysOverdue <= b.max) ?? AGING_BUCKETS[0];

      totals[bucket.label] += pending;
      grandTotal += pending;

      const entry = bySupplier.get(p.supplierId) ?? {
        supplierName: p.supplier.name,
        buckets: Object.fromEntries(AGING_BUCKETS.map((b) => [b.label, 0])),
        total: 0,
      };
      entry.buckets[bucket.label] += pending;
      entry.total += pending;
      bySupplier.set(p.supplierId, entry);
    }

    return {
      buckets: AGING_BUCKETS.map((b) => b.label),
      totals,
      grandTotal,
      bySupplier: Array.from(bySupplier.values()).sort((a, b) => b.total - a.total),
    };
  }
}
