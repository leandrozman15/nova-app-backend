import { Module } from '@nestjs/common';

import { PaymentsModule } from '../payments/payments.module';
import {
  ClubEventsController,
  EventTicketScanController,
  MyEventOrdersController,
  PublicEventsController,
} from './events.controller';
import { EventOrdersService } from './event-orders.service';
import { EventsPaymentsController } from './events-payments.controller';
import { EventsService } from './events.service';

@Module({
  imports: [PaymentsModule],
  controllers: [
    ClubEventsController,
    PublicEventsController,
    EventTicketScanController,
    MyEventOrdersController,
    EventsPaymentsController,
  ],
  providers: [EventsService, EventOrdersService],
})
export class EventsModule {}
