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

  private normalize(value: string) {
    return value
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .trim()
      .toLowerCase();
  }

  /// Resuelve a qué cuenta del plan imputar una transacción operativa (categoría libre, elegida
  /// por quien carga el movimiento) sin pedirle a nadie que la clasifique contablemente a mano:
  /// busca una cuenta de Ingreso/Egreso cuyo nombre matchee la categoría, y si no hay ninguna
  /// cae en "Otros Ingresos"/"Otros Egresos". Null si el club todavía no tiene plan de cuentas.
  private async resolveCategoryAccount(
    companyId: string,
    clubId: string,
    type: 'income' | 'expense',
    category: string,
  ) {
    const accountType = type === 'income' ? 'income' : 'expense';
    const candidates = await this.prisma.chartAccount.findMany({
      where: { companyId, clubId, type: accountType, active: true },
    });
    if (candidates.length === 0) return null;
    const needle = this.normalize(category);
    const match =
      candidates.find((a) => this.normalize(a.name) === needle) ??
      candidates.find((a) => this.normalize(a.name).includes(needle) || needle.includes(this.normalize(a.name)));
    if (match) return match;
    const fallbackName = type === 'income' ? 'otros ingresos' : 'otros egresos';
    return candidates.find((a) => this.normalize(a.name) === fallbackName) ?? candidates[0];
  }

  private async cashAccount(companyId: string, clubId: string) {
    return this.prisma.chartAccount.findFirst({
      where: { companyId, clubId, active: true, name: { contains: 'Caja', mode: 'insensitive' } },
    });
  }

  /// Contabilización automática: cada vez que se carga, edita o borra un movimiento de caja
  /// operativo (cobro de cuota, pago de proveedor, cualquier ingreso/egreso manual), el sistema
  /// posta (o reposta) solo el asiento de partida doble correspondiente, sin que nadie tenga que
  /// tipear manualmente debe/haber para cada movimiento del día a día — el libro diario manual
  /// queda reservado para ajustes contables que no vienen de un movimiento de caja.
  async postAutoEntryForTransaction(
    companyId: string,
    transaction: {
      id: string;
      clubId: string | null;
      type: 'income' | 'expense';
      category: string;
      amount: Prisma.Decimal | number | string;
      occurredAt: Date;
      description?: string | null;
      costCenterId?: string | null;
    },
  ) {
    if (!transaction.clubId) return null;
    const [cash, categoryAccount] = await Promise.all([
      this.cashAccount(companyId, transaction.clubId),
      this.resolveCategoryAccount(companyId, transaction.clubId, transaction.type, transaction.category),
    ]);
    if (!cash || !categoryAccount) return null; // El club todavía no activó el plan de cuentas.

    const amount = Number(transaction.amount);
    if (!Number.isFinite(amount) || amount <= 0) return null;

    const debitAccountId = transaction.type === 'income' ? cash.id : categoryAccount.id;
    const creditAccountId = transaction.type === 'income' ? categoryAccount.id : cash.id;

    return this.prisma.journalEntry.create({
      data: {
        companyId,
        clubId: transaction.clubId,
        date: transaction.occurredAt,
        description: transaction.description?.trim() || `${transaction.category} (automático)`,
        sourceTransactionId: transaction.id,
        lines: {
          create: [
            { accountId: debitAccountId, costCenterId: transaction.costCenterId ?? undefined, debit: amount, credit: 0 },
            { accountId: creditAccountId, costCenterId: transaction.costCenterId ?? undefined, debit: 0, credit: amount },
          ],
        },
      },
    });
  }

  /// Vuelve a contabilizar un movimiento ya existente (cambió el monto, la categoría o el tipo):
  /// borra el asiento automático anterior y postea uno nuevo con los datos actuales.
  async repostAutoEntryForTransaction(
    companyId: string,
    transaction: Parameters<AccountingService['postAutoEntryForTransaction']>[1],
  ) {
    await this.prisma.journalEntry.deleteMany({ where: { companyId, sourceTransactionId: transaction.id } });
    return this.postAutoEntryForTransaction(companyId, transaction);
  }

  /// Da de baja el asiento automático de un movimiento que se borró.
  async removeAutoEntryForTransaction(companyId: string, transactionId: string) {
    await this.prisma.journalEntry.deleteMany({ where: { companyId, sourceTransactionId: transactionId } });
  }

  /// Un asiento generado automáticamente (desde un movimiento operativo o una cuenta por pagar)
  /// no se edita ni se borra a mano desde el libro diario: se corrige editando o borrando el
  /// origen, que vuelve a contabilizarlo solo. Esto evita que el libro diario y la caja/los
  /// proveedores queden desincronizados.
  async deleteManualJournalEntry(companyId: string, id: string) {
    const entry = await this.prisma.journalEntry.findFirst({ where: { id, companyId } });
    if (!entry) throw new NotFoundException('Journal entry not found');
    if (entry.sourceTransactionId || entry.reference?.startsWith('auto:')) {
      throw new BadRequestException(
        'Este asiento se generó automáticamente: para anularlo, editá o borrá su origen (el movimiento o la factura de proveedor).',
      );
    }
    await this.prisma.journalEntry.delete({ where: { id } });
    return { ok: true };
  }

  private async findAccount(companyId: string, clubId: string, code: string, fallbackType: string) {
    return (
      (await this.prisma.chartAccount.findFirst({ where: { companyId, clubId, code, active: true } })) ??
      (await this.prisma.chartAccount.findFirst({
        where: { companyId, clubId, type: fallbackType as Prisma.ChartAccountCreateInput['type'], active: true },
      }))
    );
  }

  /// Al registrar una factura de proveedor: Debe Proveedores y Compras (gasto devengado) /
  /// Haber Cuentas por Pagar (el pasivo). Si el club no tiene plan de cuentas, no hace nada.
  async postPayableCreated(
    companyId: string,
    payable: { id: string; clubId: string; amount: Prisma.Decimal | number | string; issuedAt: Date; invoiceNumber?: string | null },
    supplierName: string,
  ) {
    const [expense, liability] = await Promise.all([
      this.findAccount(companyId, payable.clubId, '5.4', 'expense'),
      this.findAccount(companyId, payable.clubId, '2.1', 'liability'),
    ]);
    if (!expense || !liability) return null;
    const amount = Number(payable.amount);
    if (!Number.isFinite(amount) || amount <= 0) return null;
    return this.prisma.journalEntry.create({
      data: {
        companyId,
        clubId: payable.clubId,
        date: payable.issuedAt,
        description: `Factura ${payable.invoiceNumber ?? ''} de ${supplierName}`.trim(),
        reference: `auto:payable:${payable.id}`,
        lines: {
          create: [
            { accountId: expense.id, debit: amount, credit: 0 },
            { accountId: liability.id, debit: 0, credit: amount },
          ],
        },
      },
    });
  }

  /// Al pagar (total o parcialmente) una factura de proveedor: Debe Cuentas por Pagar
  /// (se cancela el pasivo) / Haber Caja y Bancos (sale la plata).
  async postPayablePayment(companyId: string, clubId: string, payableId: string, amount: number, supplierName: string) {
    const [cash, liability] = await Promise.all([
      this.cashAccount(companyId, clubId),
      this.findAccount(companyId, clubId, '2.1', 'liability'),
    ]);
    if (!cash || !liability || !Number.isFinite(amount) || amount <= 0) return null;
    return this.prisma.journalEntry.create({
      data: {
        companyId,
        clubId,
        date: new Date(),
        description: `Pago a ${supplierName}`,
        reference: `auto:payable-payment:${payableId}:${Date.now()}`,
        lines: {
          create: [
            { accountId: liability.id, debit: amount, credit: 0 },
            { accountId: cash.id, debit: 0, credit: amount },
          ],
        },
      },
    });
  }

  /// Libro mayor de una cuenta: todos sus movimientos ordenados por fecha con saldo corrido,
  /// para poder "entrar" a un número del balance y ver qué lo compone.
  async accountLedger(companyId: string, accountId: string) {
    const account = await this.account(companyId, accountId);
    const lines = await this.prisma.journalEntryLine.findMany({
      where: { accountId },
      include: { journalEntry: true, costCenter: { select: { id: true, name: true, color: true } } },
      orderBy: { journalEntry: { date: 'asc' } },
    });
    const debitNature = new Set(['asset', 'expense']);
    let running = 0;
    const movements = lines.map((line) => {
      const delta = debitNature.has(account.type)
        ? Number(line.debit) - Number(line.credit)
        : Number(line.credit) - Number(line.debit);
      running += delta;
      return {
        date: line.journalEntry.date,
        description: line.journalEntry.description,
        journalEntryId: line.journalEntryId,
        sourceTransactionId: line.journalEntry.sourceTransactionId,
        debit: Number(line.debit),
        credit: Number(line.credit),
        costCenter: line.costCenter,
        runningBalance: running,
      };
    });
    return { account, movements };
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
