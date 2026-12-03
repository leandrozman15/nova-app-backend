import { Module } from '@nestjs/common';

import { AccountingModule } from '../accounting/accounting.module';
import { FinanceTransactionsController } from './finance-transactions.controller';
import { FinanceTransactionsService } from './finance-transactions.service';

@Module({
  imports: [AccountingModule],
  controllers: [FinanceTransactionsController],
  providers: [FinanceTransactionsService],
})
export class FinanceTransactionsModule {}
