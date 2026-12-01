import { Module } from '@nestjs/common';

import {
  ClubEventsController,
  PublicEventsController,
} from './events.controller';
import { EventsService } from './events.service';

@Module({
  controllers: [ClubEventsController, PublicEventsController],
  providers: [EventsService],
})
export class EventsModule {}
