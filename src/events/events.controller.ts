import {
  Body,
  Controller,
  Delete,
  Get,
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

/** Consola: eventos y entradas que organiza el club. */
@Roles(...CLUB_STAFF)
@Controller('clubs/:clubId/events')
export class ClubEventsController {
  constructor(private readonly service: EventsService) {}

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
