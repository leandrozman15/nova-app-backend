import { Module } from '@nestjs/common';

import { PlatformModule } from '../platform/platform.module';
import { SalesAgentsController } from './sales-agents.controller';
import { SalesAgentsService } from './sales-agents.service';

@Module({
  imports: [PlatformModule],
  controllers: [SalesAgentsController],
  providers: [SalesAgentsService],
  exports: [SalesAgentsService],
})
export class SalesAgentsModule {}
