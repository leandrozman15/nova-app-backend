import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import {
  CreateChartAccountDto,
  CreateJournalEntryDto,
  UpdateChartAccountDto,
} from './dto/accounting.dto';

/// Plan de cuentas base que se crea la primera vez que un club activa el libro diario.
/// Sigue la estructura clásica Activo/Pasivo/Patrimonio/Ingreso/Egreso con las cuentas
/// más comunes de un club deportivo; el club puede agregar, renombrar o desactivar cuentas después.
const DEFAULT_CHART_OF_ACCOUNTS: Array<{
  code: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  children?: Array<{ code: string; name: string }>;
}> = [
  {
    code: '1',
    name: 'Activo',
    type: 'asset',
    children: [
      { code: '1.1', name: 'Caja y Bancos' },
      { code: '1.2', name: 'Cuentas por Cobrar (Socios)' },
    ],
  },
  {
    code: '2',
    name: 'Pasivo',
    type: 'liability',
    children: [{ code: '2.1', name: 'Cuentas por Pagar (Proveedores)' }],
  },
  {
    code: '3',
    name: 'Patrimonio',
    type: 'equity',
    children: [{ code: '3.1', name: 'Resultados Acumulados' }],
  },
  {
    code: '4',
    name: 'Ingresos',
    type: 'income',
    children: [
      { code: '4.1', name: 'Cuotas Sociales' },
      { code: '4.2', name: 'Alquiler de Canchas' },
      { code: '4.3', name: 'Torneos' },
      { code: '4.4', name: 'Tienda / Marketplace' },
      { code: '4.5', name: 'Otros Ingresos' },
    ],
  },
  {
    code: '5',
    name: 'Egresos',
    type: 'expense',
    children: [
      { code: '5.1', name: 'Sueldos y Honorarios' },
      { code: '5.2', name: 'Mantenimiento de Instalaciones' },
      { code: '5.3', name: 'Servicios (luz, gas, agua)' },
      { code: '5.4', name: 'Proveedores y Compras' },
      { code: '5.5', name: 'Otros Egresos' },
    ],
  },
];

@Injectable()
export class AccountingService {
  constructor(private readonly prisma: PrismaService) {}

  private async club(companyId: string, clubId: string) {
    const club = await this.prisma.club.findFirst({ where: { id: clubId, companyId } });
    if (!club) throw new NotFoundException('Club not found');
    return club;
  }

  private async account(companyId: string, id: string) {
    const account = await this.prisma.chartAccount.findFirst({ where: { id, companyId } });
    if (!account) throw new NotFoundException('Chart account not found');
    return account;
  }

  // --- Plan de cuentas ---

  async listAccounts(companyId: string, clubId: string, includeInactive = false) {
    await this.club(companyId, clubId);
    return this.prisma.chartAccount.findMany({
      where: { companyId, clubId, ...(includeInactive ? {} : { active: true }) },
      orderBy: { code: 'asc' },
    });
  }

  async seedDefaultChartOfAccounts(companyId: string, clubId: string) {
    await this.club(companyId, clubId);
    const existing = await this.prisma.chartAccount.count({ where: { companyId, clubId } });
    if (existing > 0) {
      return { ok: true, created: 0, alreadyExisted: true };
    }

    let created = 0;
    for (const group of DEFAULT_CHART_OF_ACCOUNTS) {
      const parent = await this.prisma.chartAccount.create({
        data: { companyId, clubId, code: group.code, name: group.name, type: group.type },
      });
      created += 1;
      for (const child of group.children ?? []) {
        await this.prisma.chartAccount.create({
          data: {
            companyId,
            clubId,
            code: child.code,
            name: child.name,
            type: group.type,
            parentId: parent.id,
          },
        });
        created += 1;
      }
    }
    return { ok: true, created, alreadyExisted: false };
  }

  async createAccount(companyId: string, dto: CreateChartAccountDto) {
    await this.club(companyId, dto.clubId);
    if (dto.parentId) {
      const parent = await this.account(companyId, dto.parentId);
      if (parent.clubId !== dto.clubId) throw new BadRequestException('La cuenta padre pertenece a otro club');
    }
    const code = dto.code.trim();
    const existing = await this.prisma.chartAccount.findFirst({ where: { companyId, clubId: dto.clubId, code } });
    if (existing) throw new BadRequestException('Ya existe una cuenta con ese código');
    return this.prisma.chartAccount.create({
      data: {
        companyId,
        clubId: dto.clubId,
        code,
        name: dto.name.trim(),
        type: dto.type,
        parentId: dto.parentId,
      },
    });
  }

  async updateAccount(companyId: string, id: string, dto: UpdateChartAccountDto) {
    await this.account(companyId, id);
    return this.prisma.chartAccount.update({
      where: { id },
      data: { name: dto.name?.trim(), parentId: dto.parentId, active: dto.active },
    });
  }

  // --- Libro diario (asientos de partida doble) ---

  async createJournalEntry(companyId: string, dto: CreateJournalEntryDto) {
    await this.club(companyId, dto.clubId);

    const totalDebit = dto.lines.reduce((sum, l) => sum + l.debit, 0);
    const totalCredit = dto.lines.reduce((sum, l) => sum + l.credit, 0);
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException(
        `El asiento no balancea: debe ${totalDebit.toFixed(2)} vs. haber ${totalCredit.toFixed(2)}`,
      );
    }
    for (const line of dto.lines) {
      if (line.debit > 0 && line.credit > 0) {
        throw new BadRequestException('Cada línea del asiento debe cargar al debe o al haber, no a ambos');
      }
      if (line.debit === 0 && line.credit === 0) {
        throw new BadRequestException('Cada línea del asiento debe tener un importe en el debe o en el haber');
      }
      const account = await this.account(companyId, line.accountId);
      if (account.clubId !== dto.clubId) {
        throw new BadRequestException('Una de las cuentas pertenece a otro club');
      }
    }

    return this.prisma.journalEntry.create({
      data: {
        companyId,
        clubId: dto.clubId,
        date: new Date(dto.date),
        description: dto.description.trim(),
        reference: dto.reference,
        lines: {
          create: dto.lines.map((l) => ({
            accountId: l.accountId,
            costCenterId: l.costCenterId,
            debit: l.debit,
            credit: l.credit,
          })),
        },
      },
      include: { lines: { include: { account: true, costCenter: true } } },
    });
  }

  async listJournalEntries(companyId: string, clubId: string, from?: string, to?: string) {
    await this.club(companyId, clubId);
    const where: Prisma.JournalEntryWhereInput = { companyId, clubId };
    if (from || to) {
      where.date = {
        ...(from && { gte: new Date(from) }),
        ...(to && { lte: new Date(to) }),
      };
    }
    return this.prisma.journalEntry.findMany({
      where,
      include: { lines: { include: { account: true, costCenter: true } } },
      orderBy: { date: 'desc' },
    });
  }

  /// Balance de sumas y saldos: por cada cuenta, el total debe/haber y el saldo neto a la fecha
  /// (positivo según la naturaleza de la cuenta: debe para Activo/Egreso, haber para Pasivo/Patrimonio/Ingreso).
  async trialBalance(companyId: string, clubId: string, asOf?: string) {
    await this.club(companyId, clubId);
    const accounts = await this.prisma.chartAccount.findMany({
      where: { companyId, clubId },
      orderBy: { code: 'asc' },
    });
    const lines = await this.prisma.journalEntryLine.findMany({
      where: {
        account: { companyId, clubId },
        ...(asOf && { journalEntry: { date: { lte: new Date(asOf) } } }),
      },
      select: { accountId: true, debit: true, credit: true },
    });

    const totals = new Map<string, { debit: number; credit: number }>();
    for (const line of lines) {
      const current = totals.get(line.accountId) ?? { debit: 0, credit: 0 };
      current.debit += Number(line.debit);
      current.credit += Number(line.credit);
      totals.set(line.accountId, current);
    }

    const debitNature = new Set(['asset', 'expense']);
    return accounts.map((account) => {
      const t = totals.get(account.id) ?? { debit: 0, credit: 0 };
      const balance = debitNature.has(account.type) ? t.debit - t.credit : t.credit - t.debit;
      return {
        id: account.id,
        code: account.code,
        name: account.name,
        type: account.type,
        parentId: account.parentId,
        totalDebit: t.debit,
        totalCredit: t.credit,
        balance,
      };
    });
  }
}
