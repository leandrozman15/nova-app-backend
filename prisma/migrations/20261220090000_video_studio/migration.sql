-- AlterTable
ALTER TABLE "Club" ADD COLUMN "brandColor" TEXT;
ALTER TABLE "Club" ADD COLUMN "musicUrl" TEXT;

-- CreateEnum
CREATE TYPE "RenderJobStatus" AS ENUM ('queued', 'rendering', 'done', 'error');

-- CreateTable
CREATE TABLE "RenderJob" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "template" TEXT NOT NULL,
    "props" JSONB NOT NULL,
    "token" TEXT,
    "status" "RenderJobStatus" NOT NULL DEFAULT 'queued',
    "error" TEXT,
    "video" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "RenderJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RenderJob_token_key" ON "RenderJob"("token");
CREATE INDEX "RenderJob_companyId_idx" ON "RenderJob"("companyId");
CREATE INDEX "RenderJob_clubId_createdAt_idx" ON "RenderJob"("clubId", "createdAt");
CREATE INDEX "RenderJob_status_createdAt_idx" ON "RenderJob"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "RenderJob" ADD CONSTRAINT "RenderJob_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RenderJob" ADD CONSTRAINT "RenderJob_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;
