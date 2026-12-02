import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { CreateCostCenterDto, UpdateCostCenterDto } from './dto/cost-centers.dto';

@Injectable()
export class CostCentersService {
  constructor(private readonly prisma: PrismaService) {}

  private async club(companyId: string, clubId: string) {
    const club = await this.prisma.club.findFirst({ where: { id: clubId, companyId } });
    if (!club) throw new NotFoundException('Club not found');
    return club;
  }

  private async costCenter(companyId: string, id: string) {
    const cc = await this.prisma.costCenter.findFirst({ where: { id, companyId } });
    if (!cc) throw new NotFoundException('Cost center not found');
    return cc;
  }

  async list(companyId: string, clubId: string, includeInactive = false) {
    await this.club(companyId, clubId);
    return this.prisma.costCenter.findMany({
      where: { companyId, clubId, ...(includeInactive ? {} : { active: true }) },
      orderBy: { name: 'asc' },
    });
  }

  async create(companyId: string, dto: CreateCostCenterDto) {
    await this.club(companyId, dto.clubId);
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('El nombre es obligatorio');
    const existing = await this.prisma.costCenter.findFirst({ where: { companyId, clubId: dto.clubId, name } });
    if (existing) {
      if (existing.active) throw new BadRequestException('Ya existe un centro de costos con ese nombre');
      return this.prisma.costCenter.update({ where: { id: existing.id }, data: { active: true, ...(dto.color !== undefined && { color: dto.color }) } });
    }
    return this.prisma.costCenter.create({
      data: { companyId, clubId: dto.clubId, name, ...(dto.color !== undefined && { color: dto.color }) },
    });
  }

  async update(companyId: string, id: string, dto: UpdateCostCenterDto) {
    await this.costCenter(companyId, id);
    return this.prisma.costCenter.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        color: dto.color,
        active: dto.active,
      },
    });
  }

  async remove(companyId: string, id: string) {
    await this.costCenter(companyId, id);
    const inUse = await this.prisma.financialTransaction.count({ where: { costCenterId: id } });
    if (inUse > 0) {
      // Ya tiene movimientos: lo archivamos en lugar de borrarlo para no perder el historial.
      await this.prisma.costCenter.update({ where: { id }, data: { active: false } });
      return { ok: true, archived: true };
    }
    await this.prisma.costCenter.delete({ where: { id } });
    return { ok: true, archived: false };
  }
}
