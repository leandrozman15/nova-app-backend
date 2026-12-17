import { Body, Controller, Param, Post, Req } from '@nestjs/common';

import { Roles } from '../common/decorators/roles.decorator';
import {
  requireClubScope,
  requireCompanyId,
} from '../common/http/request-context';
import { actorOf } from '../platform/platform.controller';
import { StaffImportDto } from './staff-import.dto';
import { StaffImportService } from './staff-import.service';

/** Portal del club: la dirección sube la plantilla de su staff (entrenadores, coordinadores, control de acceso). */
@Roles('admin', 'club_admin', 'manager')
@Controller('clubs/:clubId/staff-import')
export class ClubStaffImportController {
  constructor(private readonly service: StaffImportService) {}

  @Post()
  async run(
    @Req() req: unknown,
    @Param('clubId') clubId: string,
    @Body() dto: StaffImportDto,
  ) {
    requireClubScope(req, clubId);
    await this.service.assertClubOfCompany(clubId, requireCompanyId(req));
    return this.service.run(actorOf(req), clubId, dto.rows, dto.dryRun ?? true);
  }
}
