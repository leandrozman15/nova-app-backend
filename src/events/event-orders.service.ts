import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { MercadoPagoClient, mpConfig } from '../payments/mercadopago.client';
import { PaymentAccountsService } from '../payments/payment-accounts.service';
import { PrismaService } from '../prisma/prisma.service';
import { CLUB_IN_GOOD_STANDING } from '../subscriptions/club-access';
import type {
  CreateEventOrderDto,
  EventsCommissionReportDto,
} from './dto/event-order.dto';
import {
  eventOrderCode,
  eventTicketCode,
  qrTokenFor,
  ticketCodeFromQrToken,
} from './ticket-qr';

const SETTINGS_ID = 'global';
const PENDING_ORDER_MINUTES = 30;

/** Referencia externa que viaja en la preference/pago de Mercado Pago. */
export const eventOrderReference = (orderId: string) => `event-order:${orderId}`;

type OrderItemSnapshot = {
  ticketTypeId: string;
  name: string;
  unitPrice: number;
  quantity: number;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

const ORDER_SELECT = {
  id: true,
  code: true,
  status: true,
  currency: true,
  items: true,
  subtotal: true,
  platformPercent: true,
  platformAmount: true,
  clubAmount: true,
  expiresAt: true,
  paidAt: true,
  cancelledAt: true,
  cancelReason: true,
  createdAt: true,
  event: { select: { id: true, name: true, startsAt: true } },
  club: { select: { id: true, name: true } },
  tickets: {
    select: {
      id: true,
      code: true,
      qrToken: true,
      status: true,
      holderName: true,
      usedAt: true,
      ticketType: { select: { name: true } },
    },
  },
} satisfies Prisma.EventOrderSelect;

type OrderRow = Prisma.EventOrderGetPayload<{ select: typeof ORDER_SELECT }>;

function presentOrder(order: OrderRow) {
  return {
    ...order,
    subtotal: Number(order.subtotal),
    platformPercent: Number(order.platformPercent),
    platformAmount: Number(order.platformAmount),
    clubAmount: Number(order.clubAmount),
    tickets: order.tickets.map((ticket) => ({
      ...ticket,
      ticketTypeName: ticket.ticketType.name,
      ticketType: undefined,
    })),
  };
}

/**
 * Compra de entradas de eventos: el pedido pasa a PAID (y recién ahí se emiten
 * las entradas con QR) solo cuando el backend confirma el pago contra la API de
 * Mercado Pago. El comprador no manda comprobante ni nada: paga y listo, igual
 * que una compra en Rappi/iFood/Uber.
 */
@Injectable()
export class EventOrdersService {
  private readonly logger = new Logger(EventOrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mp: MercadoPagoClient,
    private readonly accounts: PaymentAccountsService,
  ) {}

  // ----- Compra -----

  async createCheckout(firebaseUid: string, dto: CreateEventOrderDto) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid },
      select: { id: true, name: true, email: true, phone: true },
    });
    if (!user) throw new UnauthorizedException('Perfil no registrado');

    const event = await this.prisma.clubEvent.findFirst({
      where: {
        id: dto.eventId,
        status: 'PUBLISHED',
        club: CLUB_IN_GOOD_STANDING,
      },
      select: {
        id: true,
        name: true,
        companyId: true,
        clubId: true,
        maxPerBuyer: true,
        club: { select: { name: true } },
        ticketTypes: {
          where: { active: true },
          select: {
            id: true,
            name: true,
            price: true,
            capacity: true,
            sold: true,
            maxPerOrder: true,
            salesStart: true,
            salesEnd: true,
          },
        },
      },
    });
    if (!event) throw new NotFoundException('Evento no encontrado');
    if (!(await this.accounts.isConnected(event.clubId)))
      throw new BadRequestException(
        'El club todavía no habilitó el cobro online de entradas.',
      );

    await this.releaseExpiredOrders(event.id);

    const now = new Date();
    const lines: OrderItemSnapshot[] = [];
    for (const requested of dto.items) {
      const ticketType = event.ticketTypes.find(
        (candidate) => candidate.id === requested.ticketTypeId,
      );
      if (!ticketType)
        throw new BadRequestException('Algún tipo de entrada ya no existe.');
      if (ticketType.salesStart && now < ticketType.salesStart)
        throw new BadRequestException(
          `La venta de "${ticketType.name}" todavía no empezó.`,
        );
      if (ticketType.salesEnd && now > ticketType.salesEnd)
        throw new BadRequestException(
          `La venta de "${ticketType.name}" ya terminó.`,
        );
      if (
        ticketType.maxPerOrder !== null &&
        requested.quantity > ticketType.maxPerOrder
      )
        throw new BadRequestException(
          `Máximo ${ticketType.maxPerOrder} entrada${ticketType.maxPerOrder === 1 ? '' : 's'} de "${ticketType.name}" por compra.`,
        );
      lines.push({
        ticketTypeId: ticketType.id,
        name: ticketType.name,
        unitPrice: Number(ticketType.price),
        quantity: requested.quantity,
      });
    }

    if (event.maxPerBuyer !== null) {
      const requestedQuantity = lines.reduce(
        (sum, line) => sum + line.quantity,
        0,
      );
      const priorOrders = await this.prisma.eventOrder.findMany({
        where: {
          eventId: event.id,
          buyerUserId: user.id,
          OR: [{ status: 'PAID' }, { status: 'PENDING', expiresAt: { gt: now } }],
        },
        select: { items: true },
      });
      const priorQuantity = priorOrders.reduce((sum, priorOrder) => {
        const items = priorOrder.items as unknown as OrderItemSnapshot[];
        return sum + items.reduce((s, item) => s + item.quantity, 0);
      }, 0);
      if (priorQuantity + requestedQuantity > event.maxPerBuyer)
        throw new BadRequestException(
          `Máximo ${event.maxPerBuyer} entrada${event.maxPerBuyer === 1 ? '' : 's'} por persona para este evento` +
            (priorQuantity > 0 ? ` (ya tenés ${priorQuantity}).` : '.'),
        );
    }

    const settings = await this.prisma.platformSettings.upsert({
      where: { id: SETTINGS_ID },
      create: { id: SETTINGS_ID },
      update: {},
      select: { eventsPlatformPercent: true },
    });
    const platformPercent = Number(settings.eventsPlatformPercent);
    const subtotal = round2(
      lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0),
    );
    if (!(subtotal > 0))
      throw new BadRequestException('El pedido no tiene un monto a cobrar.');
    const platformAmount = round2((subtotal * platformPercent) / 100);
    const clubAmount = round2(subtotal - platformAmount);

    const order = await this.prisma.$transaction(async (tx) => {
      for (const line of lines) {
        // Bloquea el tipo de entrada mientras se chequea y reserva el cupo.
        const rows = await tx.$queryRaw<
          Array<{ id: string; capacity: number | null; sold: number }>
        >`SELECT "id", "capacity", "sold" FROM "EventTicketType" WHERE "id" = ${line.ticketTypeId} FOR UPDATE`;
        const row = rows[0];
        if (!row)
          throw new BadRequestException('Algún tipo de entrada ya no existe.');
        if (row.capacity !== null && row.sold + line.quantity > row.capacity)
          throw new ConflictException(
            `No quedan suficientes entradas de "${line.name}".`,
          );
        await tx.eventTicketType.update({
          where: { id: line.ticketTypeId },
          data: { sold: { increment: line.quantity } },
        });
      }

      return tx.eventOrder.create({
        data: {
          code: eventOrderCode(),
          buyerUserId: user.id,
          eventId: event.id,
          clubId: event.clubId,
          companyId: event.companyId,
          items: lines as unknown as Prisma.InputJsonValue,
          subtotal,
          platformPercent,
          platformAmount,
          clubAmount,
          buyerName: user.name || user.email,
          buyerEmail: user.email,
          buyerPhone: user.phone,
          expiresAt: new Date(Date.now() + PENDING_ORDER_MINUTES * 60_000),
        },
        select: { id: true, code: true, expiresAt: true },
      });
    });

    const config = mpConfig();
    const quantity = lines.reduce((sum, line) => sum + line.quantity, 0);
    try {
      const accessToken = await this.accounts.accessTokenFor(event.clubId);
      const preference = await this.mp.createPreference(accessToken, {
        title:
          `${quantity} entrada${quantity > 1 ? 's' : ''} - ${event.name} - ${event.club.name}`.slice(
            0,
            250,
          ),
        amount: subtotal,
        currency: 'ARS',
        externalReference: eventOrderReference(order.id),
        payerEmail: user.email,
        notificationUrl: `${config.publicApiUrl}/events/mercadopago/webhook?order=${order.id}`,
        backUrl: `${config.publicAppUrl}/dashboard/member/events/orders/${order.id}`,
        expiresAt: order.expiresAt,
        idempotencyKey: `pref-event-order:${order.id}`,
      });
      await this.prisma.eventOrder.update({
        where: { id: order.id },
        data: { mpPreferenceId: preference.id },
      });
      return {
        orderId: order.id,
        code: order.code,
        checkoutUrl: config.testMode
          ? (preference.sandbox_init_point ?? preference.init_point)
          : preference.init_point,
      };
    } catch (error) {
      // No se pudo generar el link: se cancela el pedido y se libera el cupo reservado.
      await this.cancelOrder(order.id, 'No se pudo generar el link de pago');
      throw error;
    }
  }

  async listMine(firebaseUid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid },
      select: { id: true },
    });
    if (!user) return [];
    const orders = await this.prisma.eventOrder.findMany({
      where: { buyerUserId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: ORDER_SELECT,
    });
    return orders.map(presentOrder);
  }

  async getMine(firebaseUid: string, id: string) {
    const order = await this.requireOwnOrder(firebaseUid, id);
    return presentOrder(order);
  }

  /** Vuelta del checkout: confirma sin esperar el webhook (misma verificación igual). */
  async syncMine(firebaseUid: string, id: string, paymentId: string) {
    if (!/^\d{1,20}$/.test(paymentId))
      throw new BadRequestException('Pago inválido');
    await this.requireOwnOrder(firebaseUid, id);
    await this.applyPayment(id, paymentId);
    const order = await this.prisma.eventOrder.findUniqueOrThrow({
      where: { id },
      select: ORDER_SELECT,
    });
    return presentOrder(order);
  }

  private async requireOwnOrder(firebaseUid: string, id: string) {
    const order = await this.prisma.eventOrder.findFirst({
      where: { id, buyer: { firebaseUid } },
      select: ORDER_SELECT,
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    return order;
  }

  // ----- Confirmación automática del pago (webhook + vuelta del checkout) -----

  /**
   * Confirma (o no) el pago de un pedido. Idempotente: puede llamarse varias
   * veces (reintentos del webhook) sin duplicar entradas ni movimientos.
   */
  async applyPayment(orderId: string, paymentId: string) {
    const order = await this.prisma.eventOrder.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        code: true,
        status: true,
        eventId: true,
        clubId: true,
        companyId: true,
        currency: true,
        subtotal: true,
        items: true,
        mpPaymentId: true,
      },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    // Ya resuelto (pagado, cancelado o vencido): una notificación repetida no hace nada.
    if (order.status !== 'PENDING') return;

    const accessToken = await this.accounts.accessTokenFor(order.clubId);
    const payment = await this.mp.getPayment(accessToken, paymentId);

    if (payment.external_reference !== eventOrderReference(order.id)) {
      this.logger.warn(
        `Pago ${paymentId} no corresponde al pedido ${order.id}`,
      );
      throw new BadRequestException('El pago no corresponde a este pedido');
    }

    if (payment.status !== 'approved') {
      await this.prisma.eventOrder.update({
        where: { id: order.id },
        data: {
          mpPaymentStatus: payment.status,
          ...(order.mpPaymentId ? {} : { mpPaymentId: String(payment.id) }),
        },
      });
      return;
    }

    const amountOk =
      payment.transaction_amount + 0.001 >= Number(order.subtotal);
    if (!amountOk || payment.currency_id !== order.currency) {
      this.logger.error(
        `Pago ${payment.id} con monto/moneda distinto para el pedido ${order.id}`,
      );
      await this.prisma.eventOrder.update({
        where: { id: order.id },
        data: {
          mpPaymentId: String(payment.id),
          mpPaymentStatus: 'amount_mismatch',
        },
      });
      return;
    }

    const items = (order.items as unknown as OrderItemSnapshot[]) ?? [];
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.eventOrder.updateMany({
        where: { id: order.id, status: 'PENDING' },
        data: {
          status: 'PAID',
          paidAt: payment.date_approved
            ? new Date(payment.date_approved)
            : new Date(),
          mpPaymentId: String(payment.id),
          mpPaymentStatus: 'approved',
        },
      });
      if (updated.count === 0) return; // otra llamada en paralelo ya lo resolvió

      let position = 0;
      for (const item of items) {
        for (let i = 0; i < item.quantity; i += 1) {
          const code = eventTicketCode(order.code, position);
          position += 1;
          await tx.eventTicket.create({
            data: {
              orderId: order.id,
              ticketTypeId: item.ticketTypeId,
              eventId: order.eventId,
              clubId: order.clubId,
              code,
              qrToken: qrTokenFor(code),
              unitPrice: item.unitPrice,
            },
          });
        }
      }

      await tx.financialTransaction.create({
        data: {
          companyId: order.companyId,
          clubId: order.clubId,
          type: 'income',
          category: 'Entradas de eventos',
          amount: payment.transaction_amount,
          currency: payment.currency_id,
          occurredAt: payment.date_approved
            ? new Date(payment.date_approved)
            : new Date(),
          description: `Entradas ${order.code} (Mercado Pago)`,
          reference: `mp:${payment.id}`,
        },
      });
    });
  }

  /** Cancela un pedido pendiente y libera el cupo reservado (comprador o sistema). */
  async cancelOrder(orderId: string, reason: string) {
    const order = await this.prisma.eventOrder.findUnique({
      where: { id: orderId },
      select: { id: true, status: true, items: true },
    });
    if (!order || order.status !== 'PENDING') return;
    const items = (order.items as unknown as OrderItemSnapshot[]) ?? [];
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.eventOrder.updateMany({
        where: { id: order.id, status: 'PENDING' },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason },
      });
      if (updated.count === 0) return;
      for (const item of items) {
        await tx.eventTicketType.update({
          where: { id: item.ticketTypeId },
          data: { sold: { decrement: item.quantity } },
        });
      }
    });
  }

  /** Pedidos vencidos sin pagar: se cancelan y liberan su cupo antes de vender más. */
  private async releaseExpiredOrders(eventId: string) {
    const stale = await this.prisma.eventOrder.findMany({
      where: { eventId, status: 'PENDING', expiresAt: { lt: new Date() } },
      select: { id: true },
      take: 50,
    });
    for (const order of stale)
      await this.cancelOrder(order.id, 'Venció el tiempo para pagar');
  }

  async cancelMine(firebaseUid: string, id: string) {
    const order = await this.requireOwnOrder(firebaseUid, id);
    if (order.status !== 'PENDING')
      throw new ConflictException('Este pedido ya no se puede cancelar.');
    await this.cancelOrder(id, 'Cancelado por el comprador');
    return { ok: true };
  }

  // ----- Consola del club -----

  /**
   * Ingreso de Fluxion por venta de entradas (panel de superadmin), pedido por
   * pedido, igual que `CommissionsService.report` para la tienda.
   */
  async commissionReport(dto: EventsCommissionReportDto) {
    let paidAtFilter: Prisma.DateTimeFilter | undefined;
    if (dto.period) {
      const [year, month] = dto.period.split('-').map(Number);
      paidAtFilter = {
        gte: new Date(Date.UTC(year, month - 1, 1)),
        lt: new Date(Date.UTC(year, month, 1)),
      };
    }
    const orders = await this.prisma.eventOrder.findMany({
      where: {
        status: 'PAID',
        ...(dto.clubId && { clubId: dto.clubId }),
        ...(dto.eventId && { eventId: dto.eventId }),
        ...(paidAtFilter && { paidAt: paidAtFilter }),
      },
      orderBy: { paidAt: 'desc' },
      take: 500,
      select: {
        id: true,
        code: true,
        subtotal: true,
        platformPercent: true,
        platformAmount: true,
        clubAmount: true,
        paidAt: true,
        event: { select: { id: true, name: true } },
        club: { select: { id: true, name: true } },
      },
    });

    const rows = orders.map((order) => ({
      ...order,
      subtotal: Number(order.subtotal),
      platformPercent: Number(order.platformPercent),
      // En entradas no hay comercio intermediario: lo que cobra Fluxion es
      // directamente platformAmount (a diferencia de la tienda, donde
      // platformAmount se reparte entre club y Fluxion).
      platformAmount: Number(order.platformAmount),
      clubAmount: Number(order.clubAmount),
    }));

    const totals = { sales: 0, fluxion: 0, club: 0 };
    for (const row of rows) {
      totals.sales += row.subtotal;
      totals.fluxion += row.platformAmount;
      totals.club += row.clubAmount;
    }
    for (const key of Object.keys(totals) as Array<keyof typeof totals>)
      totals[key] = Math.round(totals[key] * 100) / 100;
    return { rows, totals };
  }

  async listForClub(companyId: string, clubId: string, eventId?: string) {
    const orders = await this.prisma.eventOrder.findMany({
      where: {
        companyId,
        clubId,
        status: 'PAID',
        ...(eventId && { eventId }),
      },
      orderBy: { paidAt: 'desc' },
      take: 500,
      select: {
        id: true,
        code: true,
        buyerName: true,
        buyerPhone: true,
        subtotal: true,
        clubAmount: true,
        paidAt: true,
        event: { select: { id: true, name: true } },
        tickets: { select: { id: true, status: true, ticketType: { select: { name: true } } } },
      },
    });
    return orders.map((order) => ({
      ...order,
      subtotal: Number(order.subtotal),
      clubAmount: Number(order.clubAmount),
      tickets: order.tickets.map((ticket) => ({
        ...ticket,
        ticketTypeName: ticket.ticketType.name,
        ticketType: undefined,
      })),
    }));
  }

  /** Control de acceso en la puerta: valida el QR y marca la entrada como usada. */
  async scanTicket(clubId: string, scannedByUid: string, qrToken: string) {
    const code = ticketCodeFromQrToken(qrToken);
    if (!code) throw new ForbiddenException('QR inválido');

    const ticket = await this.prisma.eventTicket.findFirst({
      where: { code, clubId },
      select: {
        id: true,
        status: true,
        holderName: true,
        usedAt: true,
        ticketType: { select: { name: true, event: { select: { name: true } } } },
        order: { select: { buyerName: true } },
      },
    });
    if (!ticket) throw new NotFoundException('Entrada no encontrada');
    if (ticket.status === 'VOID')
      throw new ConflictException('Esta entrada fue anulada');
    if (ticket.status === 'USED')
      throw new ConflictException(
        `Esta entrada ya se escaneó${ticket.usedAt ? ` (${ticket.usedAt.toLocaleString('es-AR')})` : ''}`,
      );

    const updated = await this.prisma.eventTicket.updateMany({
      where: { id: ticket.id, status: 'VALID' },
      data: { status: 'USED', usedAt: new Date(), usedByUid: scannedByUid },
    });
    if (updated.count === 0)
      throw new ConflictException('Esta entrada ya se escaneó');

    return {
      ok: true,
      ticketTypeName: ticket.ticketType.name,
      eventName: ticket.ticketType.event.name,
      holderName: ticket.holderName ?? ticket.order.buyerName,
    };
  }
}
