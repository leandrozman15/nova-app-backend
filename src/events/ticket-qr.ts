import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

/**
 * Token firmado (HMAC-SHA256) que lleva el QR de una entrada: `<code>.<firma>`.
 * Se firma sobre el código legible de la entrada (conocido antes de insertarla),
 * así que se puede validar sin ir a la base — la marca de "usada" sí necesita la
 * base (para que no entren dos personas con el mismo QR), pero la autenticidad del
 * QR en sí se puede chequear offline.
 * EVENT_TICKET_QR_SECRET: cualquier string largo y random (no se rota entradas ya emitidas).
 */
function secret(): string {
  const raw = process.env.EVENT_TICKET_QR_SECRET;
  if (!raw) throw new Error('EVENT_TICKET_QR_SECRET no está configurada');
  return raw;
}

function sign(code: string): string {
  return createHmac('sha256', secret()).update(code).digest('base64url');
}

export function qrTokenFor(code: string): string {
  return `${code}.${sign(code)}`;
}

/** Devuelve el código de la entrada si la firma es válida; null si el QR fue alterado. */
export function ticketCodeFromQrToken(token: string): string | null {
  const dot = token.lastIndexOf('.');
  if (dot < 0) return null;
  const code = token.slice(0, dot);
  const signaturePart = token.slice(dot + 1);
  if (!code || !signaturePart) return null;
  const expected = sign(code);
  const given = Buffer.from(signaturePart);
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted))
    return null;
  return code;
}

const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/** Código legible del pedido: "EV-7K2M9". */
export function eventOrderCode(): string {
  let code = 'EV-';
  for (let index = 0; index < 5; index += 1)
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

/** Código legible de una entrada puntual dentro del pedido: "EV-7K2M9-2". */
export function eventTicketCode(orderCode: string, position: number): string {
  return `${orderCode}-${position + 1}`;
}
