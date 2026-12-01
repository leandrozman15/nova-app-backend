-- Eventos del club con venta de entradas (fase 1: evento + tipos de entrada, sin compra/pago todavía).
CREATE TYPE "ClubEventStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED', 'CANCELLED');

CREATE TABLE "ClubEvent" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "clubId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "venueName" TEXT,
  "venueAddress" TEXT,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3),
  "imageUrl" TEXT,
  "status" "ClubEventStatus" NOT NULL DEFAULT 'DRAFT',
  "publishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ClubEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ClubEvent_companyId_clubId_idx" ON "ClubEvent"("companyId", "clubId");
CREATE INDEX "ClubEvent_status_startsAt_idx" ON "ClubEvent"("status", "startsAt");
ALTER TABLE "ClubEvent" ADD CONSTRAINT "ClubEvent_companyId_fkey"
  FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClubEvent" ADD CONSTRAINT "ClubEvent_clubId_fkey"
  FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "EventTicketType" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "price" DECIMAL(12,2) NOT NULL,
  "capacity" INTEGER,
  "salesStart" TIMESTAMP(3),
  "salesEnd" TIMESTAMP(3),
  "active" BOOLEAN NOT NULL DEFAULT true,
  "position" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EventTicketType_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EventTicketType_eventId_active_idx" ON "EventTicketType"("eventId", "active");
ALTER TABLE "EventTicketType" ADD CONSTRAINT "EventTicketType_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "ClubEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
