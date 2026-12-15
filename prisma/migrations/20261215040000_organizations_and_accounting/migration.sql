-- Multi-tenancy + double-entry accounting.
-- Existing data is adopted into a default workspace before constraints apply,
-- so this migration is safe on a populated database.

-- ---------------------------------------------------------------------------
-- 1. New tenant and ledger tables
-- ---------------------------------------------------------------------------

CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'free',
    "booksLockedThrough" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Membership" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'owner',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "normalBalance" TEXT NOT NULL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "JournalEntry" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "memo" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "sourceRef" TEXT,
    "status" TEXT NOT NULL DEFAULT 'posted',
    "postedBy" TEXT,
    "postedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversalOfId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalEntry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "JournalLine" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "debit" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "description" TEXT,

    CONSTRAINT "JournalLine_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Organization_slug_key" ON "Organization"("slug");
CREATE UNIQUE INDEX "Membership_orgId_userId_key" ON "Membership"("orgId", "userId");
CREATE INDEX "Membership_userId_idx" ON "Membership"("userId");
CREATE UNIQUE INDEX "Account_orgId_code_key" ON "Account"("orgId", "code");
CREATE INDEX "Account_orgId_type_idx" ON "Account"("orgId", "type");
CREATE UNIQUE INDEX "JournalEntry_orgId_source_sourceRef_key" ON "JournalEntry"("orgId", "source", "sourceRef");
CREATE UNIQUE INDEX "JournalEntry_reversalOfId_key" ON "JournalEntry"("reversalOfId");
CREATE INDEX "JournalEntry_orgId_date_idx" ON "JournalEntry"("orgId", "date");
CREATE INDEX "JournalLine_entryId_idx" ON "JournalLine"("entryId");
CREATE INDEX "JournalLine_accountId_idx" ON "JournalLine"("accountId");

ALTER TABLE "Membership" ADD CONSTRAINT "Membership_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Account" ADD CONSTRAINT "Account_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "JournalLine" ADD CONSTRAINT "JournalLine_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "JournalEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "JournalLine" ADD CONSTRAINT "JournalLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- 2. Adopt existing rows into a default workspace
-- ---------------------------------------------------------------------------

INSERT INTO "Organization" ("id", "name", "slug", "plan", "createdAt")
VALUES ('org_default_ledgersentry', 'LedgerSentry Workspace', 'default', 'free', CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

ALTER TABLE "Invoice" ADD COLUMN "orgId" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "orgId" TEXT;
ALTER TABLE "MatchResult" ADD COLUMN "orgId" TEXT;
ALTER TABLE "Rule" ADD COLUMN "orgId" TEXT;
ALTER TABLE "PolicyDocument" ADD COLUMN "orgId" TEXT;
ALTER TABLE "ComplianceResult" ADD COLUMN "orgId" TEXT;
ALTER TABLE "ReviewItem" ADD COLUMN "orgId" TEXT;
ALTER TABLE "VendorAlias" ADD COLUMN "orgId" TEXT;
ALTER TABLE "AgentRun" ADD COLUMN "orgId" TEXT;
ALTER TABLE "EvalResult" ADD COLUMN "orgId" TEXT;

UPDATE "Invoice" SET "orgId" = 'org_default_ledgersentry';
UPDATE "Transaction" SET "orgId" = 'org_default_ledgersentry';
UPDATE "Rule" SET "orgId" = 'org_default_ledgersentry';
UPDATE "PolicyDocument" SET "orgId" = 'org_default_ledgersentry';
UPDATE "VendorAlias" SET "orgId" = 'org_default_ledgersentry';
UPDATE "AgentRun" SET "orgId" = 'org_default_ledgersentry';
UPDATE "EvalResult" SET "orgId" = 'org_default_ledgersentry';

UPDATE "MatchResult" m
SET "orgId" = i."orgId"
FROM "Invoice" i
WHERE m."invoiceId" = i."id";

UPDATE "ComplianceResult" c
SET "orgId" = d."orgId"
FROM "PolicyDocument" d
WHERE c."documentId" = d."id";

UPDATE "ReviewItem" r
SET "orgId" = COALESCE(
  (SELECT i."orgId"
     FROM "MatchResult" m
     JOIN "Invoice" i ON i."id" = m."invoiceId"
    WHERE m."id" = r."refId"),
  (SELECT p."orgId" FROM "PolicyDocument" p WHERE p."id" = r."refId"),
  'org_default_ledgersentry'
);

-- Existing reviewer accounts become owners of the adopted workspace.
INSERT INTO "Membership" ("id", "orgId", "userId", "role", "createdAt")
SELECT 'mem_' || "id", 'org_default_ledgersentry', "id", 'owner', CURRENT_TIMESTAMP
FROM "User"
ON CONFLICT ("orgId", "userId") DO NOTHING;

ALTER TABLE "Invoice" ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "Transaction" ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "MatchResult" ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "Rule" ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "PolicyDocument" ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "ComplianceResult" ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "ReviewItem" ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "VendorAlias" ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "AgentRun" ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "EvalResult" ALTER COLUMN "orgId" SET NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. Tenant foreign keys
-- ---------------------------------------------------------------------------

ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MatchResult" ADD CONSTRAINT "MatchResult_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Rule" ADD CONSTRAINT "Rule_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PolicyDocument" ADD CONSTRAINT "PolicyDocument_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ComplianceResult" ADD CONSTRAINT "ComplianceResult_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReviewItem" ADD CONSTRAINT "ReviewItem_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VendorAlias" ADD CONSTRAINT "VendorAlias_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EvalResult" ADD CONSTRAINT "EvalResult_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- 4. Replace global uniqueness with per-tenant uniqueness
-- ---------------------------------------------------------------------------

DROP INDEX "Invoice_number_key";
DROP INDEX "Invoice_vendorClean_idx";
CREATE UNIQUE INDEX "Invoice_orgId_number_key" ON "Invoice"("orgId", "number");
CREATE INDEX "Invoice_orgId_vendorClean_idx" ON "Invoice"("orgId", "vendorClean");

DROP INDEX "Transaction_reference_key";
DROP INDEX "Transaction_payer_idx";
CREATE UNIQUE INDEX "Transaction_orgId_reference_key" ON "Transaction"("orgId", "reference");
CREATE INDEX "Transaction_orgId_payer_idx" ON "Transaction"("orgId", "payer");

CREATE INDEX "MatchResult_orgId_idx" ON "MatchResult"("orgId");

DROP INDEX "Rule_code_key";
CREATE UNIQUE INDEX "Rule_orgId_code_key" ON "Rule"("orgId", "code");

DROP INDEX "PolicyDocument_title_key";
DROP INDEX "PolicyDocument_vendor_idx";
CREATE UNIQUE INDEX "PolicyDocument_orgId_title_key" ON "PolicyDocument"("orgId", "title");
CREATE INDEX "PolicyDocument_orgId_vendor_idx" ON "PolicyDocument"("orgId", "vendor");

CREATE INDEX "ComplianceResult_orgId_idx" ON "ComplianceResult"("orgId");

DROP INDEX "ReviewItem_status_idx";
CREATE INDEX "ReviewItem_orgId_status_idx" ON "ReviewItem"("orgId", "status");

DROP INDEX "VendorAlias_alias_key";
DROP INDEX "VendorAlias_vendorClean_idx";
CREATE UNIQUE INDEX "VendorAlias_orgId_alias_key" ON "VendorAlias"("orgId", "alias");
CREATE INDEX "VendorAlias_orgId_vendorClean_idx" ON "VendorAlias"("orgId", "vendorClean");

CREATE INDEX "AgentRun_orgId_startedAt_idx" ON "AgentRun"("orgId", "startedAt");
CREATE INDEX "EvalResult_orgId_createdAt_idx" ON "EvalResult"("orgId", "createdAt");
