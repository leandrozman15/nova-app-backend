import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type ClubEventStatus } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { CLUB_IN_GOOD_STANDING } from '../subscriptions/club-access';
import {
  CreateEventDto,
  CreateTicketTypeDto,
  UpdateEventDto,
  UpdateTicketTypeDto,
} from './dto/event.dto';

const EVENT_SELECT = {
  id: true,
  clubId: true,
  name: true,
  description: true,
  venueName: true,
  venueAddress: true,
  startsAt: true,
  endsAt: true,
  imageUrl: true,
  status: true,
  publishedAt: true,
  maxPerBuyer: true,
  updatedAt: true,
} satisfies Prisma.ClubEventSelect;

const TICKET_TYPE_SELECT = {
  id: true,
  eventId: true,
  name: true,
  description: true,
  price: true,
  capacity: true,
  maxPerOrder: true,
  salesStart: true,
  salesEnd: true,
  active: true,
  position: true,
  updatedAt: true,
} satisfies Prisma.EventTicketTypeSelect;

type EventRow = Prisma.ClubEventGetPayload<{ select: typeof EVENT_SELECT }>;
type TicketTypeRow = Prisma.EventTicketTypeGetPayload<{
  select: typeof TICKET_TYPE_SELECT;
}>;

function money(value: Prisma.Decimal) {
  return Number(value);
}

function presentTicketType(row: TicketTypeRow) {
  return { ...row, price: money(row.price) };
}

function presentEvent(row: EventRow, ticketTypes?: TicketTypeRow[]) {
  return {
    ...row,
    ...(ticketTypes && { ticketTypes: ticketTypes.map(presentTicketType) }),
  };
}

/** Eventos del club y sus tipos de entrada (fase 1: ABM, sin compra/pago). */
@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  // ----- Consola del club -----

  async list(companyId: string, clubId: string) {
    await this.requireClub(companyId, clubId);
    const rows = await this.prisma.clubEvent.findMany({
      where: { companyId, clubId },
      select: { ...EVENT_SELECT, ticketTypes: { select: TICKET_TYPE_SELECT } },
      orderBy: [{ startsAt: 'desc' }],
    });
    return rows.map((row) => presentEvent(row, row.ticketTypes));
  }

  async get(companyId: string, clubId: string, id: string) {
    const row = await this.requireEvent(companyId, clubId, id, true);
    return presentEvent(
      row,
      (row as EventRow & { ticketTypes: TicketTypeRow[] }).ticketTypes,
    );
  }

  async create(companyId: string, clubId: string, dto: CreateEventDto) {
    await this.requireClub(companyId, clubId);
    const data = this.toData(dto);
    this.assertDates(data.startsAt, data.endsAt);
    const row = await this.prisma.clubEvent.create({
      data: {
        ...data,
        name: dto.name,
        startsAt: new Date(dto.startsAt),
        companyId,
        clubId,
      },
      select: EVENT_SELECT,
    });
    return presentEvent(row);
  }

  async update(
    companyId: string,
    clubId: string,
    id: string,
    dto: UpdateEventDto,
  ) {
    const current = await this.requireEvent(companyId, clubId, id);
    const data = this.toData(dto);
    this.assertDates(
      data.startsAt ?? current.startsAt,
      data.endsAt !== undefined ? data.endsAt : current.endsAt,
    );
    const row = await this.prisma.clubEvent.update({
      where: { id },
      data,
      select: EVENT_SELECT,
    });
    return presentEvent(row);
  }

  async setStatus(
    companyId: string,
    clubId: string,
    id: string,
    status: ClubEventStatus,
  ) {
    const current = await this.requireEvent(companyId, clubId, id, true);
    if (status === 'PUBLISHED') {
      const ticketTypes = (
        current as EventRow & { ticketTypes: TicketTypeRow[] }
      ).ticketTypes;
      if (!ticketTypes.some((ticket) => ticket.active))
        throw new BadRequestException(
          'Para publicar cargá al menos un tipo de entrada activo.',
        );
    }
    const row = await this.prisma.clubEvent.update({
      where: { id },
      data: {
        status,
        ...(status === 'PUBLISHED' && !current.publishedAt
          ? { publishedAt: new Date() }
          : {}),
      },
      select: EVENT_SELECT,
    });
    return presentEvent(row);
  }

  async remove(companyId: string, clubId: string, id: string) {
    await this.requireEvent(companyId, clubId, id);
    await this.prisma.clubEvent.delete({ where: { id } });
    return { ok: true };
  }

  // ----- Tipos de entrada -----

  async listTicketTypes(companyId: string, clubId: string, eventId: string) {
    await this.requireEvent(companyId, clubId, eventId);
    const rows = await this.prisma.eventTicketType.findMany({
      where: { eventId },
      select: TICKET_TYPE_SELECT,
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(presentTicketType);
  }

  async createTicketType(
    companyId: string,
    clubId: string,
    eventId: string,
    dto: CreateTicketTypeDto,
  ) {
    await this.requireEvent(companyId, clubId, eventId);
    const data = this.ticketTypeData(dto);
    this.assertSalesWindow(data.salesStart, data.salesEnd);
    const row = await this.prisma.eventTicketType.create({
      data: { ...data, name: dto.name, price: dto.price, eventId },
      select: TICKET_TYPE_SELECT,
    });
    return presentTicketType(row);
  }

  async updateTicketType(
    companyId: string,
    clubId: string,
    eventId: string,
    id: string,
    dto: UpdateTicketTypeDto,
  ) {
    const current = await this.requireTicketType(
      companyId,
      clubId,
      eventId,
      id,
    );
    const data = this.ticketTypeData(dto);
    this.assertSalesWindow(
      data.salesStart !== undefined ? data.salesStart : current.salesStart,
      data.salesEnd !== undefined ? data.salesEnd : current.salesEnd,
    );
    const row = await this.prisma.eventTicketType.update({
      where: { id },
      data,
      select: TICKET_TYPE_SELECT,
    });
    return presentTicketType(row);
  }

  async removeTicketType(
    companyId: string,
    clubId: string,
    eventId: string,
    id: string,
  ) {
    await this.requireTicketType(companyId, clubId, eventId, id);
    await this.prisma.eventTicketType.delete({ where: { id } });
    return { ok: true };
  }

  // ----- App (usuarios con cuenta) -----

  /** Eventos publicados, próximos o en curso, de clubes al día con la plataforma. */
  async listPublic(clubId?: string) {
    const rows = await this.prisma.clubEvent.findMany({
      where: {
        status: 'PUBLISHED',
        startsAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        club: CLUB_IN_GOOD_STANDING,
        ...(clubId && { clubId }),
      },
      select: {
        ...EVENT_SELECT,
        club: { select: { id: true, name: true, logoUrl: true, city: true } },
        ticketTypes: {
          where: { active: true },
          select: TICKET_TYPE_SELECT,
          orderBy: { position: 'asc' },
        },
      },
      orderBy: { startsAt: 'asc' },
      take: 200,
    });
    return rows.map((row) => ({
      ...presentEvent(row, row.ticketTypes),
      club: row.club,
    }));
  }

  async getPublic(id: string) {
    const row = await this.prisma.clubEvent.findFirst({
      where: {
        id,
        status: { in: ['PUBLISHED', 'CLOSED'] },
        club: CLUB_IN_GOOD_STANDING,
      },
      select: {
        ...EVENT_SELECT,
        club: { select: { id: true, name: true, logoUrl: true, city: true } },
        ticketTypes: {
          where: { active: true },
          select: TICKET_TYPE_SELECT,
          orderBy: { position: 'asc' },
        },
      },
    });
    if (!row) throw new NotFoundException('Evento no encontrado');
    return { ...presentEvent(row, row.ticketTypes), club: row.club };
  }

  // ----- helpers -----

  private toData(dto: UpdateEventDto | CreateEventDto) {
    return {
      name: dto.name,
      description: dto.description === '' ? null : dto.description,
      venueName: dto.venueName === '' ? null : dto.venueName,
      venueAddress: dto.venueAddress === '' ? null : dto.venueAddress,
      startsAt: dto.startsAt ? new Date(dto.startsAt) : undefined,
      endsAt:
        dto.endsAt === null
          ? null
          : dto.endsAt
            ? new Date(dto.endsAt)
            : undefined,
      imageUrl: dto.imageUrl === '' ? null : dto.imageUrl,
      maxPerBuyer: dto.maxPerBuyer === null ? null : dto.maxPerBuyer,
    };
  }

  private ticketTypeData(dto: UpdateTicketTypeDto | CreateTicketTypeDto) {
    return {
      name: dto.name,
      description: dto.description === '' ? null : dto.description,
      price: dto.price,
      capacity: dto.capacity === null ? null : dto.capacity,
      maxPerOrder: dto.maxPerOrder === null ? null : dto.maxPerOrder,
      salesStart:
        dto.salesStart === null
          ? null
          : dto.salesStart
            ? new Date(dto.salesStart)
            : undefined,
      salesEnd:
        dto.salesEnd === null
          ? null
          : dto.salesEnd
            ? new Date(dto.salesEnd)
            : undefined,
      active: dto.active,
      position: dto.position,
    };
  }

  private assertDates(startsAt?: Date, endsAt?: Date | null) {
    if (startsAt && endsAt && endsAt < startsAt)
      throw new BadRequestException(
        'La fecha de fin tiene que ser posterior a la de inicio.',
      );
  }

  private assertSalesWindow(salesStart?: Date | null, salesEnd?: Date | null) {
    if (salesStart && salesEnd && salesEnd < salesStart)
      throw new BadRequestException(
        'La venta no puede terminar antes de empezar.',
      );
  }

  private async requireClub(companyId: string, clubId: string) {
    const club = await this.prisma.club.findFirst({
      where: { id: clubId, companyId },
      select: { id: true },
    });
    if (!club) throw new NotFoundException('Club no encontrado');
  }

  private async requireEvent(
    companyId: string,
    clubId: string,
    id: string,
    withTicketTypes = false,
  ) {
    const event = await this.prisma.clubEvent.findFirst({
      where: { id, companyId, clubId },
      select: withTicketTypes
        ? { ...EVENT_SELECT, ticketTypes: { select: TICKET_TYPE_SELECT } }
        : EVENT_SELECT,
    });
    if (!event) throw new NotFoundException('Evento no encontrado');
    return event as EventRow & { ticketTypes?: TicketTypeRow[] };
  }

  private async requireTicketType(
    companyId: string,
    clubId: string,
    eventId: string,
    id: string,
  ) {
    const ticketType = await this.prisma.eventTicketType.findFirst({
      where: { id, eventId, event: { companyId, clubId } },
      select: TICKET_TYPE_SELECT,
    });
    if (!ticketType)
      throw new NotFoundException('Tipo de entrada no encontrado');
    return ticketType;
  }
}
