import { Body, Controller, Get, NotFoundException, Param, Patch, Req, UseGuards } from '@nestjs/common';
import { IsBoolean } from 'class-validator';

import { NoTenant } from '../common/decorators/no-tenant.decorator';
import { AuditService } from '../platform/audit.service';
import { PlatformAdminGuard } from '../platform/platform-admin.guard';
import { actorOf } from '../platform/platform.controller';
import { PrismaService } from '../prisma/prisma.service';

export class SetSubLeaguesDto {
  @IsBoolean()
  enabled!: boolean;
}

/** Panel de Fluxion: ligas y habilitación de sub-ligas (solo Fluxion puede activarlas). */
@NoTenant()
@UseGuards(PlatformAdminGuard)
@Controller('platform/leagues')
export class PlatformLeaguesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list() {
    const leagues = await this.prisma.league.findMany({
      where: { parentId: null },
      select: {
        id: true,
        name: true,
        season: true,
        subLeaguesEnabled: true,
        createdAt: true,
        municipality: { select: { name: true } },
        _count: { select: { clubs: true, subLeagues: true } },
      },
      orderBy: { name: 'asc' },
    });
    return leagues.map(({ _count, municipality, ...l }) => ({
      ...l,
      municipalityName: municipality?.name ?? null,
      clubCount: _count.clubs,
      subLeagueCount: _count.subLeagues,
    }));
  }

  @Patch(':id/sub-leagues')
  async setSubLeagues(@Req() req: unknown, @Param('id') id: string, @Body() dto: SetSubLeaguesDto) {
    const before = await this.prisma.league.findUnique({ where: { id }, select: { id: true, parentId: true, subLeaguesEnabled: true } });
    if (!before || before.parentId) throw new NotFoundException('Liga no encontrada');
    const league = await this.prisma.league.update({
      where: { id },
      data: { subLeaguesEnabled: dto.enabled },
      select: { id: true, subLeaguesEnabled: true },
    });
    await this.audit.record(
      actorOf(req),
      dto.enabled ? 'league.subleagues.enable' : 'league.subleagues.disable',
      { type: 'League', id },
      { before: { subLeaguesEnabled: before.subLeaguesEnabled }, after: { subLeaguesEnabled: league.subLeaguesEnabled } },
    );
    return league;
  }
}
