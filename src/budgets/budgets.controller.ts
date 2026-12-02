import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';

import { Roles } from '../common/decorators/roles.decorator';
import { requireCompanyId } from '../common/http/request-context';
import { BudgetsService } from './budgets.service';
import { CopyPreviousBudgetDto, UpsertBudgetDto } from './dto/budgets.dto';

const CLUB_STAFF = ['admin', 'club_admin', 'manager', 'coordinator'] as const;

@Controller('budgets')
@Roles(...CLUB_STAFF)
export class BudgetsController {
  constructor(private readonly budgetsService: BudgetsService) {}

  @Get()
  list(@Req() req: unknown, @Query('clubId') clubId: string, @Query('year') year: string, @Query('month') month: string) {
    return this.budgetsService.list(requireCompanyId(req), clubId, Number(year), Number(month));
  }

  @Post()
  upsert(@Req() req: unknown, @Body() dto: UpsertBudgetDto) {
    return this.budgetsService.upsert(requireCompanyId(req), dto);
  }

  @Post('copy-previous')
  copyPrevious(@Req() req: unknown, @Body() dto: CopyPreviousBudgetDto) {
    return this.budgetsService.copyPrevious(requireCompanyId(req), dto);
  }
}
