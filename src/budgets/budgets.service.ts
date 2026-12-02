import { Injectable, NotFoundException } from '@nestjs/common';
import { FinancialTransactionType } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { CopyPreviousBudgetDto, UpsertBudgetDto } from './dto/budgets.dto';

@Injectable()
export class BudgetsService {
  constructor(private readonly prisma: PrismaService) {}

  private async club(companyId: string, clubId: string) {
    const club = await this.prisma.club.findFirst({ where: { id: clubId, companyId } });
    if (!club) throw new NotFoundException('Club not found');
    return club;
  }

  async list(companyId: string, clubId: string, year: number, month: number) {
    await this.club(companyId, clubId);
    return this.prisma.budget.findMany({ where: { companyId, clubId, year, month }, orderBy: [{ type: 'asc' }, { category: 'asc' }] });
  }

  async upsert(companyId: string, dto: UpsertBudgetDto) {
    await this.club(companyId, dto.clubId);
    const category = dto.category.trim();
    const existing = await this.prisma.budget.findFirst({
      where: { companyId, clubId: dto.clubId, year: dto.year, month: dto.month, type: dto.type as FinancialTransactionType, category },
    });

    if (dto.plannedAmount <= 0) {
      if (existing) await this.prisma.budget.delete({ where: { id: existing.id } });
      return { ok: true, deleted: true };
    }

    if (existing) {
      return this.prisma.budget.update({ where: { id: existing.id }, data: { plannedAmount: dto.plannedAmount } });
    }
    return this.prisma.budget.create({
      data: {
        companyId,
        clubId: dto.clubId,
        year: dto.year,
        month: dto.month,
        type: dto.type as FinancialTransactionType,
        category,
        plannedAmount: dto.plannedAmount,
      },
    });
  }

  async copyPrevious(companyId: string, dto: CopyPreviousBudgetDto) {
    await this.club(companyId, dto.clubId);
    const prevMonth = dto.month === 1 ? 12 : dto.month - 1;
    const prevYear = dto.month === 1 ? dto.year - 1 : dto.year;
    const previous = await this.prisma.budget.findMany({ where: { companyId, clubId: dto.clubId, year: prevYear, month: prevMonth } });
    if (previous.length === 0) return { ok: true, copied: 0 };

    let copied = 0;
    for (const b of previous) {
      await this.prisma.budget.upsert({
        where: { clubId_year_month_type_category: { clubId: dto.clubId, year: dto.year, month: dto.month, type: b.type, category: b.category } },
        update: { plannedAmount: b.plannedAmount },
        create: {
          companyId,
          clubId: dto.clubId,
          year: dto.year,
          month: dto.month,
          type: b.type,
          category: b.category,
          plannedAmount: b.plannedAmount,
        },
      });
      copied += 1;
    }
    return { ok: true, copied };
  }
}
