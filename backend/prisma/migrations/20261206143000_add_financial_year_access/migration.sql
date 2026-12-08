
BEGIN;

-- CreateTable
CREATE TABLE "FinancialYearAccess" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "financialYear" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedBy" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancialYearAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialYearDateRule" (
    "id" SERIAL NOT NULL,
    "accessId" INTEGER NOT NULL,
    "formKey" TEXT NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "isRestricted" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "FinancialYearDateRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialYearAccessLog" (
    "id" SERIAL NOT NULL,
    "accessId" INTEGER NOT NULL,
    "previousConfig" JSONB,
    "newConfig" JSONB NOT NULL,
    "changedBy" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancialYearAccessLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinancialYearDateRule_accessId_formKey_fieldKey_key"
ON "FinancialYearDateRule"("accessId", "formKey", "fieldKey");

-- CreateIndex
CREATE INDEX "FinancialYearAccessLog_createdAt_idx"
ON "FinancialYearAccessLog"("createdAt");

-- AddForeignKey
ALTER TABLE "FinancialYearDateRule"
ADD CONSTRAINT "FinancialYearDateRule_accessId_fkey"
FOREIGN KEY ("accessId")
REFERENCES "FinancialYearAccess"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialYearAccessLog"
ADD CONSTRAINT "FinancialYearAccessLog_accessId_fkey"
FOREIGN KEY ("accessId")
REFERENCES "FinancialYearAccess"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
