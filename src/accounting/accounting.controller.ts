import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';

import { Roles } from '../common/decorators/roles.decorator';
import { parseBooleanFlag } from '../common/http/pagination';
import { requireCompanyId } from '../common/http/request-context';
import { AccountingService } from './accounting.service';
import {
  CreateChartAccountDto,
  CreateJournalEntryDto,
  SeedChartOfAccountsDto,
  UpdateChartAccountDto,
} from './dto/accounting.dto';

const CLUB_STAFF = ['admin', 'club_admin', 'manager', 'coordinator'] as const;

@Controller('accounting')
@Roles(...CLUB_STAFF)
export class AccountingController {
  constructor(private readonly accountingService: AccountingService) {}

  @Get('accounts')
  listAccounts(
    @Req() req: unknown,
    @Query('clubId') clubId: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.accountingService.listAccounts(requireCompanyId(req), clubId, parseBooleanFlag(includeInactive));
  }

  @Post('accounts')
  createAccount(@Req() req: unknown, @Body() dto: CreateChartAccountDto) {
    return this.accountingService.createAccount(requireCompanyId(req), dto);
  }

  @Patch('accounts/:id')
  updateAccount(@Req() req: unknown, @Param('id') id: string, @Body() dto: UpdateChartAccountDto) {
    return this.accountingService.updateAccount(requireCompanyId(req), id, dto);
  }

  @Post('accounts/seed-defaults')
  seedDefaults(@Req() req: unknown, @Body() dto: SeedChartOfAccountsDto) {
    return this.accountingService.seedDefaultChartOfAccounts(requireCompanyId(req), dto.clubId);
  }

  @Get('journal-entries')
  listJournalEntries(
    @Req() req: unknown,
    @Query('clubId') clubId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.accountingService.listJournalEntries(requireCompanyId(req), clubId, from, to);
  }

  @Post('journal-entries')
  createJournalEntry(@Req() req: unknown, @Body() dto: CreateJournalEntryDto) {
    return this.accountingService.createJournalEntry(requireCompanyId(req), dto);
  }

  @Get('trial-balance')
  trialBalance(@Req() req: unknown, @Query('clubId') clubId: string, @Query('asOf') asOf?: string) {
    return this.accountingService.trialBalance(requireCompanyId(req), clubId, asOf);
  }

  @Get('accounts/:id/ledger')
  accountLedger(@Req() req: unknown, @Param('id') id: string) {
    return this.accountingService.accountLedger(requireCompanyId(req), id);
  }

  @Delete('journal-entries/:id')
  deleteJournalEntry(@Req() req: unknown, @Param('id') id: string) {
    return this.accountingService.deleteManualJournalEntry(requireCompanyId(req), id);
  }
}
