-- Compra de entradas de eventos (fase 2): pedido, confirmación de pago y la entrada con QR.
ALTER TABLE "EventTicketType" ADD COLUMN "sold" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PlatformSettings" ADD COLUMN "eventsPlatformPercent" DECIMAL(5,2) NOT NULL DEFAULT 10;

CREATE TYPE "EventOrderStatus" AS ENUM ('PENDING', 'PAID', 'CANCELLED', 'EXPIRED');
CREATE TYPE "EventTicketStatus" AS ENUM ('VALID', 'USED', 'VOID');

CREATE TABLE "EventOrder" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "buyerUserId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "clubId" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "status" "EventOrderStatus" NOT NULL DEFAULT 'PENDING',
  "currency" TEXT NOT NULL DEFAULT 'ARS',
  "items" JSONB NOT NULL,
  "subtotal" DECIMAL(12,2) NOT NULL,
  "platformPercent" DECIMAL(5,2) NOT NULL,
  "platformAmount" DECIMAL(12,2) NOT NULL,
  "clubAmount" DECIMAL(12,2) NOT NULL,
  "buyerName" TEXT,
  "buyerEmail" TEXT,
  "buyerPhone" TEXT,
  "mpPreferenceId" TEXT,
  "mpPaymentId" TEXT,
  "mpPaymentStatus" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "paidAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  "cancelReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EventOrder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EventOrder_code_key" ON "EventOrder"("code");
CREATE INDEX "EventOrder_buyerUserId_createdAt_idx" ON "EventOrder"("buyerUserId", "createdAt");
CREATE INDEX "EventOrder_eventId_status_idx" ON "EventOrder"("eventId", "status");
CREATE INDEX "EventOrder_clubId_status_idx" ON "EventOrder"("clubId", "status");
CREATE INDEX "EventOrder_status_expiresAt_idx" ON "EventOrder"("status", "expiresAt");
ALTER TABLE "EventOrder" ADD CONSTRAINT "EventOrder_buyerUserId_fkey"
  FOREIGN KEY ("buyerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EventOrder" ADD CONSTRAINT "EventOrder_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "ClubEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EventOrder" ADD CONSTRAINT "EventOrder_clubId_fkey"
  FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "EventTicket" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "ticketTypeId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "clubId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "qrToken" TEXT NOT NULL,
  "status" "EventTicketStatus" NOT NULL DEFAULT 'VALID',
  "holderName" TEXT,
  "unitPrice" DECIMAL(12,2) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "usedByUid" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EventTicket_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EventTicket_code_key" ON "EventTicket"("code");
CREATE UNIQUE INDEX "EventTicket_qrToken_key" ON "EventTicket"("qrToken");
CREATE INDEX "EventTicket_orderId_idx" ON "EventTicket"("orderId");
CREATE INDEX "EventTicket_eventId_status_idx" ON "EventTicket"("eventId", "status");
CREATE INDEX "EventTicket_clubId_status_idx" ON "EventTicket"("clubId", "status");
ALTER TABLE "EventTicket" ADD CONSTRAINT "EventTicket_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "EventOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EventTicket" ADD CONSTRAINT "EventTicket_ticketTypeId_fkey"
  FOREIGN KEY ("ticketTypeId") REFERENCES "EventTicketType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
