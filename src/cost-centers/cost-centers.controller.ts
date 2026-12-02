import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';

import { Roles } from '../common/decorators/roles.decorator';
import { parseBooleanFlag } from '../common/http/pagination';
import { requireCompanyId } from '../common/http/request-context';
import { CostCentersService } from './cost-centers.service';
import { CreateCostCenterDto, UpdateCostCenterDto } from './dto/cost-centers.dto';

const CLUB_STAFF = ['admin', 'club_admin', 'manager', 'coordinator'] as const;

@Controller('cost-centers')
@Roles(...CLUB_STAFF)
export class CostCentersController {
  constructor(private readonly costCentersService: CostCentersService) {}

  @Get()
  list(@Req() req: unknown, @Query('clubId') clubId: string, @Query('includeInactive') includeInactive?: string) {
    return this.costCentersService.list(requireCompanyId(req), clubId, parseBooleanFlag(includeInactive));
  }

  @Post()
  create(@Req() req: unknown, @Body() dto: CreateCostCenterDto) {
    return this.costCentersService.create(requireCompanyId(req), dto);
  }

  @Patch(':id')
  update(@Req() req: unknown, @Param('id') id: string, @Body() dto: UpdateCostCenterDto) {
    return this.costCentersService.update(requireCompanyId(req), id, dto);
  }

  @Delete(':id')
  remove(@Req() req: unknown, @Param('id') id: string) {
    return this.costCentersService.remove(requireCompanyId(req), id);
  }
}
