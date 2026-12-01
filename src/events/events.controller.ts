import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';

import { NoTenant } from '../common/decorators/no-tenant.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import {
  requireClubScope,
  requireCompanyId,
} from '../common/http/request-context';
import type { RequestWithAuth } from '../common/interfaces/request-with-auth.interface';
import { PlatformAdminGuard } from '../platform/platform-admin.guard';
import { EventOrdersService } from './event-orders.service';
import {
  CreateEventOrderDto,
  EventsCommissionReportDto,
  ScanTicketDto,
  SyncEventOrderDto,
} from './dto/event-order.dto';
import {
  CreateEventDto,
  CreateTicketTypeDto,
  EventStatusDto,
  ListPublicEventsDto,
  UpdateEventDto,
  UpdateTicketTypeDto,
} from './dto/event.dto';
import { EventsService } from './events.service';

const CLUB_STAFF = ['admin', 'club_admin', 'manager', 'coordinator'];
const CLUB_STAFF_OR_DOOR = [...CLUB_STAFF, 'access_control'];

/** Consola: eventos y entradas que organiza el club. */
@Roles(...CLUB_STAFF)
@Controller('clubs/:clubId/events')
export class ClubEventsController {
  constructor(
    private readonly service: EventsService,
    private readonly orders: EventOrdersService,
  ) {}

  @Get()
  list(@Req() req: unknown, @Param('clubId') clubId: string) {
    requireClubScope(req, clubId);
    return this.service.list(requireCompanyId(req), clubId);
  }

  @Get(':id')
  get(
    @Req() req: unknown,
    @Param('clubId') clubId: string,
    @Param('id') id: string,
  ) {
    requireClubScope(req, clubId);
    return this.service.get(requireCompanyId(req), clubId, id);
  }

  @Post()
  create(
    @Req() req: unknown,
    @Param('clubId') clubId: string,
    @Body() dto: CreateEventDto,
  ) {
    requireClubScope(req, clubId);
    return this.service.create(requireCompanyId(req), clubId, dto);
  }

  @Patch(':id')
  update(
    @Req() req: unknown,
    @Param('clubId') clubId: string,
    @Param('id') id: string,
    @Body() dto: UpdateEventDto,
  ) {
    requireClubScope(req, clubId);
    return this.service.update(requireCompanyId(req), clubId, id, dto);
  }

  @Post(':id/status')
  setStatus(
    @Req() req: unknown,
    @Param('clubId') clubId: string,
    @Param('id') id: string,
    @Body() dto: EventStatusDto,
  ) {
    requireClubScope(req, clubId);
    return this.service.setStatus(
      requireCompanyId(req),
      clubId,
      id,
      dto.status,
    );
  }

  @Delete(':id')
  remove(
    @Req() req: unknown,
    @Param('clubId') clubId: string,
    @Param('id') id: string,
  ) {
    requireClubScope(req, clubId);
    return this.service.remove(requireCompanyId(req), clubId, id);
  }

  @Get(':id/ticket-types')
  listTicketTypes(
    @Req() req: unknown,
    @Param('clubId') clubId: string,
    @Param('id') id: string,
  ) {
    requireClubScope(req, clubId);
    return this.service.listTicketTypes(requireCompanyId(req), clubId, id);
  }

  @Post(':id/ticket-types')
  createTicketType(
    @Req() req: unknown,
    @Param('clubId') clubId: string,
    @Param('id') id: string,
    @Body() dto: CreateTicketTypeDto,
  ) {
    requireClubScope(req, clubId);
    return this.service.createTicketType(
      requireCompanyId(req),
      clubId,
      id,
      dto,
    );
  }

  @Patch(':id/ticket-types/:ticketTypeId')
  updateTicketType(
    @Req() req: unknown,
    @Param('clubId') clubId: string,
    @Param('id') id: string,
    @Param('ticketTypeId') ticketTypeId: string,
    @Body() dto: UpdateTicketTypeDto,
  ) {
    requireClubScope(req, clubId);
    return this.service.updateTicketType(
      requireCompanyId(req),
      clubId,
      id,
      ticketTypeId,
      dto,
    );
  }

  @Delete(':id/ticket-types/:ticketTypeId')
  removeTicketType(
    @Req() req: unknown,
    @Param('clubId') clubId: string,
    @Param('id') id: string,
    @Param('ticketTypeId') ticketTypeId: string,
  ) {
    requireClubScope(req, clubId);
    return this.service.removeTicketType(
      requireCompanyId(req),
      clubId,
      id,
      ticketTypeId,
    );
  }

  /** Pedidos pagados (quién compró, cuántas entradas, cuánto le quedó al club). */
  @Get('orders/list')
  listOrders(
    @Req() req: unknown,
    @Param('clubId') clubId: string,
    @Query('eventId') eventId?: string,
  ) {
    requireClubScope(req, clubId);
    return this.orders.listForClub(requireCompanyId(req), clubId, eventId);
  }
}

/** Control de acceso en la puerta: escanea el QR y marca la entrada como usada. */
@Roles(...CLUB_STAFF_OR_DOOR)
@Controller('clubs/:clubId/events/ticket-scan')
export class EventTicketScanController {
  constructor(private readonly orders: EventOrdersService) {}

  @Post()
  @HttpCode(200)
  scan(
    @Req() req: unknown,
    @Param('clubId') clubId: string,
    @Body() dto: ScanTicketDto,
  ) {
    requireClubScope(req, clubId);
    return this.orders.scanTicket(
      clubId,
      (req as RequestWithAuth).auth!.uid,
      dto.qrToken,
    );
  }
}

/** App: compra de entradas (usuario con cuenta) y sus pedidos. */
@NoTenant()
@Controller('users/me/event-orders')
export class MyEventOrdersController {
  constructor(private readonly orders: EventOrdersService) {}

  @Get()
  list(@Req() req: unknown) {
    return this.orders.listMine((req as RequestWithAuth).auth!.uid);
  }

  @Get(':id')
  get(@Req() req: unknown, @Param('id') id: string) {
    return this.orders.getMine((req as RequestWithAuth).auth!.uid, id);
  }

  @Post()
  create(@Req() req: unknown, @Body() dto: CreateEventOrderDto) {
    return this.orders.createCheckout(
      (req as RequestWithAuth).auth!.uid,
      dto,
    );
  }

  @Post(':id/sync')
  @HttpCode(200)
  sync(
    @Req() req: unknown,
    @Param('id') id: string,
    @Body() dto: SyncEventOrderDto,
  ) {
    return this.orders.syncMine(
      (req as RequestWithAuth).auth!.uid,
      id,
      dto.paymentId,
    );
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Req() req: unknown, @Param('id') id: string) {
    return this.orders.cancelMine((req as RequestWithAuth).auth!.uid, id);
  }
}

/** App: eventos publicados (usuarios con cuenta). */
@NoTenant()
@UseGuards(ThrottlerGuard)
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Controller('public/events')
export class PublicEventsController {
  constructor(private readonly service: EventsService) {}

  @Get()
  list(@Query() query: ListPublicEventsDto) {
    return this.service.listPublic(query.clubId);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.service.getPublic(id);
  }
}

/** Panel de Fluxion: ingreso por venta de entradas (comisión de la plataforma). */
@NoTenant()
@UseGuards(PlatformAdminGuard)
@Controller('platform/events-commissions')
export class PlatformEventsCommissionsController {
  constructor(private readonly orders: EventOrdersService) {}

  @Get('report')
  report(@Query() dto: EventsCommissionReportDto) {
    return this.orders.commissionReport(dto);
  }
}
