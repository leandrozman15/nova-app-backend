-- CreateTable
CREATE TABLE "ClubProject" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL DEFAULT 'other',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "priority" TEXT NOT NULL DEFAULT 'medium',
    "responsible" TEXT,
    "facility" TEXT,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClubProject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClubProjectLine" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "concept" TEXT NOT NULL,
    "category" TEXT,
    "plannedAmount" INTEGER NOT NULL DEFAULT 0,
    "spentAmount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClubProjectLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClubProjectEvent" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT,
    "note" TEXT,
    "author" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClubProjectEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClubProjectAttachment" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "author" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClubProjectAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClubProject_clubId_status_idx" ON "ClubProject"("clubId", "status");
CREATE INDEX "ClubProjectLine_projectId_idx" ON "ClubProjectLine"("projectId");
CREATE INDEX "ClubProjectEvent_projectId_createdAt_idx" ON "ClubProjectEvent"("projectId", "createdAt");
CREATE INDEX "ClubProjectAttachment_projectId_createdAt_idx" ON "ClubProjectAttachment"("projectId", "createdAt");

-- AddForeignKey
ALTER TABLE "ClubProject" ADD CONSTRAINT "ClubProject_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClubProject" ADD CONSTRAINT "ClubProject_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClubProjectLine" ADD CONSTRAINT "ClubProjectLine_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ClubProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClubProjectEvent" ADD CONSTRAINT "ClubProjectEvent_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ClubProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClubProjectAttachment" ADD CONSTRAINT "ClubProjectAttachment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ClubProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
