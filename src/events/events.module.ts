import { Module } from '@nestjs/common';

import { PaymentsModule } from '../payments/payments.module';
import { PlatformModule } from '../platform/platform.module';
import {
  ClubEventsController,
  EventTicketScanController,
  MyEventOrdersController,
  PlatformEventsCommissionsController,
  PublicEventsController,
} from './events.controller';
import { EventOrdersService } from './event-orders.service';
import { EventsPaymentsController } from './events-payments.controller';
import { EventsService } from './events.service';

@Module({
  imports: [PaymentsModule, PlatformModule],
  controllers: [
    ClubEventsController,
    PublicEventsController,
    EventTicketScanController,
    MyEventOrdersController,
    EventsPaymentsController,
    PlatformEventsCommissionsController,
  ],
  providers: [EventsService, EventOrdersService],
})
export class EventsModule {}
