-- AlterTable
ALTER TABLE "Club" ADD COLUMN "salesAgentId" TEXT;

-- CreateEnum
CREATE TYPE "SalesAgentStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "SalesCommissionStatus" AS ENUM ('PENDING', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "ReferralBonusStatus" AS ENUM ('PENDING', 'APPLIED');

-- CreateTable
CREATE TABLE "SalesAgent" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "city" TEXT,
    "province" TEXT,
    "status" "SalesAgentStatus" NOT NULL DEFAULT 'ACTIVE',
    "clubCommissionPct" DECIMAL(5,2) NOT NULL DEFAULT 40,
    "schoolCommissionPct" DECIMAL(5,2) NOT NULL DEFAULT 35,
    "notes" TEXT,
    "deactivatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesAgent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesCommission" (
    "id" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "invoiceAmount" DECIMAL(12,2) NOT NULL,
    "ratePct" DECIMAL(5,2) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" "SalesCommissionStatus" NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3),
    "paymentRef" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesCommission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesReferralBonus" (
    "id" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "referringClubId" TEXT NOT NULL,
    "referredClubId" TEXT NOT NULL,
    "status" "ReferralBonusStatus" NOT NULL DEFAULT 'PENDING',
    "appliedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesReferralBonus_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SalesAgent_code_key" ON "SalesAgent"("code");
CREATE INDEX "SalesAgent_status_idx" ON "SalesAgent"("status");

-- CreateIndex
CREATE UNIQUE INDEX "SalesCommission_invoiceId_key" ON "SalesCommission"("invoiceId");
CREATE INDEX "SalesCommission_agentId_period_idx" ON "SalesCommission"("agentId", "period");
CREATE INDEX "SalesCommission_status_idx" ON "SalesCommission"("status");

-- CreateIndex
CREATE UNIQUE INDEX "SalesReferralBonus_referringClubId_referredClubId_key" ON "SalesReferralBonus"("referringClubId", "referredClubId");
CREATE INDEX "SalesReferralBonus_agentId_status_idx" ON "SalesReferralBonus"("agentId", "status");

-- CreateIndex
CREATE INDEX "Club_salesAgentId_idx" ON "Club"("salesAgentId");

-- AddForeignKey
ALTER TABLE "Club" ADD CONSTRAINT "Club_salesAgentId_fkey" FOREIGN KEY ("salesAgentId") REFERENCES "SalesAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesCommission" ADD CONSTRAINT "SalesCommission_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "SalesAgent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesCommission" ADD CONSTRAINT "SalesCommission_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesCommission" ADD CONSTRAINT "SalesCommission_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "SubscriptionInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesReferralBonus" ADD CONSTRAINT "SalesReferralBonus_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "SalesAgent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesReferralBonus" ADD CONSTRAINT "SalesReferralBonus_referringClubId_fkey" FOREIGN KEY ("referringClubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesReferralBonus" ADD CONSTRAINT "SalesReferralBonus_referredClubId_fkey" FOREIGN KEY ("referredClubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;
