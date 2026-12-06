import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { NoTenant } from '../common/decorators/no-tenant.decorator';
import { PlatformAdminGuard } from '../platform/platform-admin.guard';
import { actorOf } from '../platform/platform.controller';
import {
  AssignClubDto,
  CreateSalesAgentDto,
  ListCommissionsDto,
  MarkCommissionsDto,
  UpdateSalesAgentDto,
} from './dto/sales-agent.dto';
import { SalesAgentsService } from './sales-agents.service';

/** Panel de Fluxion: vendedores a comisión, su cartera de clubes y la liquidación mensual. */
@NoTenant()
@UseGuards(PlatformAdminGuard)
@Controller('platform/sales-agents')
export class SalesAgentsController {
  constructor(private readonly service: SalesAgentsService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Get('unassigned-clubs')
  unassignedClubs() {
    return this.service.unassignedClubs();
  }

  @Get('commissions')
  listCommissions(@Query() query: ListCommissionsDto) {
    return this.service.listCommissions(query);
  }

  @Post('commissions/mark')
  markCommissions(@Req() req: unknown, @Body() dto: MarkCommissionsDto) {
    return this.service.markCommissions(actorOf(req), dto);
  }

  @Post('referral-bonuses/:id/apply')
  applyReferralBonus(@Req() req: unknown, @Param('id') id: string) {
    return this.service.applyReferralBonus(actorOf(req), id);
  }

  @Get(':id')
  detail(@Param('id') id: string) {
    return this.service.detail(id);
  }

  @Post()
  create(@Req() req: unknown, @Body() dto: CreateSalesAgentDto) {
    return this.service.create(actorOf(req), dto);
  }

  @Patch(':id')
  update(
    @Req() req: unknown,
    @Param('id') id: string,
    @Body() dto: UpdateSalesAgentDto,
  ) {
    return this.service.update(actorOf(req), id, dto);
  }

  @Post(':id/clubs')
  assignClub(
    @Req() req: unknown,
    @Param('id') id: string,
    @Body() dto: AssignClubDto,
  ) {
    return this.service.assignClub(actorOf(req), id, dto);
  }

  @Post(':id/clubs/:clubId/remove')
  unassignClub(
    @Req() req: unknown,
    @Param('id') id: string,
    @Param('clubId') clubId: string,
  ) {
    return this.service.unassignClub(actorOf(req), id, clubId);
  }
}
