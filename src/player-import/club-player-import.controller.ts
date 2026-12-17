import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';

import { Roles } from '../common/decorators/roles.decorator';
import {
  requireClubScope,
  requireCompanyId,
} from '../common/http/request-context';
import { actorOf } from '../platform/platform.controller';
import { PlayerImportDto } from './player-import.dto';
import { PlayerImportService } from './player-import.service';

/**
 * Portal del club: la dirección descarga la plantilla de jugadores de su club y la sube.
 * Misma revisión fila por fila y mismo cupo del plan que la implantación del panel de Fluxion.
 */
@Roles('admin', 'club_admin', 'manager')
@Controller('clubs/:clubId/player-import')
export class ClubPlayerImportController {
  constructor(private readonly service: PlayerImportService) {}

  @Get('template')
  async template(@Req() req: unknown, @Param('clubId') clubId: string) {
    await this.scope(req, clubId);
    return this.service.templateData(clubId);
  }

  @Post()
  async run(
    @Req() req: unknown,
    @Param('clubId') clubId: string,
    @Body() dto: PlayerImportDto,
  ) {
    await this.scope(req, clubId);
    return this.service.run(
      actorOf(req),
      clubId,
      dto.rows,
      dto.dryRun ?? true,
      dto.autoCreate ?? true,
    );
  }

  private async scope(req: unknown, clubId: string) {
    requireClubScope(req, clubId);
    await this.service.assertClubOfCompany(clubId, requireCompanyId(req));
  }
}
