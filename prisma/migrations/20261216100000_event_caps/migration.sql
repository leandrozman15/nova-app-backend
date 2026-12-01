-- Topes de compra para entradas de eventos: por tipo de entrada (por pedido) y por evento (por comprador).
ALTER TABLE "EventTicketType" ADD COLUMN "maxPerOrder" INTEGER;
ALTER TABLE "ClubEvent" ADD COLUMN "maxPerBuyer" INTEGER;
