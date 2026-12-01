import {
  BadGatewayException,
  Controller,
  Headers,
  HttpCode,
  Logger,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';

import { Public } from '../common/decorators/public.decorator';
import { mpConfig } from '../payments/mercadopago.client';
import { isValidWebhookSignature } from '../payments/webhook-signature';
import { EventOrdersService } from './event-orders.service';

/**
 * Notificaciones de pago de Mercado Pago para pedidos de entradas. Responde
 * 200 rápido; el estado real se confirma siempre contra la API de Mercado
 * Pago (la notificación sola nunca alcanza para emitir una entrada).
 */
@Public()
@Controller('events/mercadopago')
export class EventsPaymentsController {
  private readonly logger = new Logger(EventsPaymentsController.name);

  constructor(private readonly orders: EventOrdersService) {}

  @SkipThrottle()
  @Post('webhook')
  @HttpCode(200)
  async webhook(
    @Query() query: Record<string, string | undefined>,
    @Headers('x-signature') signature: string | undefined,
    @Headers('x-request-id') requestId: string | undefined,
    @Req() req: unknown,
  ) {
    const body = ((req as { body?: unknown }).body ?? {}) as {
      type?: string;
      topic?: string;
      data?: { id?: string };
    };
    const type = query.type ?? query.topic ?? body.type ?? body.topic;
    const paymentId = query['data.id'] ?? body.data?.id ?? query.id;
    const orderId = query.order;

    const secret = mpConfig().webhookSecret;
    if (
      secret &&
      !isValidWebhookSignature({
        signatureHeader: signature,
        requestId,
        dataId: paymentId,
        secret,
      })
    ) {
      this.logger.warn(`Webhook con firma inválida (pago ${paymentId ?? '-'})`);
      return { ok: true };
    }
    if (
      type !== 'payment' ||
      !paymentId ||
      !orderId ||
      !/^\d{1,20}$/.test(String(paymentId))
    )
      return { ok: true };

    try {
      await this.orders.applyPayment(orderId, String(paymentId));
    } catch (error) {
      // Mercado Pago reintenta si no respondemos 2xx: solo devolvemos error cuando
      // la falla es transitoria (su API no respondió); el resto se loguea.
      this.logger.warn(
        `Webhook pago ${paymentId} pedido ${orderId}: ${String(error)}`,
      );
      if (error instanceof BadGatewayException) throw error;
    }
    return { ok: true };
  }
}
