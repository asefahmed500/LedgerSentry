-- AlterTable
ALTER TABLE "ComplianceResult" ADD COLUMN     "reviewStatus" TEXT NOT NULL DEFAULT 'unreviewed',
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedBy" TEXT;

-- AlterTable
ALTER TABLE "MatchResult" ADD COLUMN     "reviewNote" TEXT,
ADD COLUMN     "reviewStatus" TEXT NOT NULL DEFAULT 'unreviewed',
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedBy" TEXT;

-- AlterTable
ALTER TABLE "ReviewItem" ADD COLUMN     "decisionNote" TEXT;

-- CreateTable
CREATE TABLE "VendorAlias" (
    "id" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "aliasClean" TEXT NOT NULL,
    "vendor" TEXT NOT NULL,
    "vendorClean" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'review',
    "confidence" INTEGER NOT NULL DEFAULT 100,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VendorAlias_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VendorAlias_alias_key" ON "VendorAlias"("alias");

-- CreateIndex
CREATE INDEX "VendorAlias_vendorClean_idx" ON "VendorAlias"("vendorClean");

-- CreateIndex
CREATE INDEX "ComplianceResult_reviewStatus_idx" ON "ComplianceResult"("reviewStatus");

-- CreateIndex
CREATE INDEX "MatchResult_reviewStatus_idx" ON "MatchResult"("reviewStatus");
