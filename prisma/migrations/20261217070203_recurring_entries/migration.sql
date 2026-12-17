-- CreateEnum
CREATE TYPE "RecurringMode" AS ENUM ('AUTO', 'CONFIRM');

-- CreateEnum
CREATE TYPE "RecurringOccurrenceStatus" AS ENUM ('POSTED', 'SKIPPED');

-- CreateTable
CREATE TABLE "recurring_entry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "kind" "TransactionKind" NOT NULL,
    "accountId" TEXT NOT NULL,
    "categoryId" TEXT,
    "merchantId" TEXT,
    "frequency" "SubscriptionInterval" NOT NULL DEFAULT 'MONTH',
    "anchorDay" INTEGER NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "maxOccurrences" INTEGER,
    "resumeOn" DATE,
    "mode" "RecurringMode" NOT NULL DEFAULT 'CONFIRM',
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recurring_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_occurrence" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "status" "RecurringOccurrenceStatus" NOT NULL,
    "amount" DECIMAL(14,2),
    "transactionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recurring_occurrence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recurring_entry_userId_endedAt_idx" ON "recurring_entry"("userId", "endedAt");

-- CreateIndex
CREATE UNIQUE INDEX "recurring_occurrence_transactionId_key" ON "recurring_occurrence"("transactionId");

-- CreateIndex
CREATE INDEX "recurring_occurrence_userId_dueDate_idx" ON "recurring_occurrence"("userId", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "recurring_occurrence_entryId_dueDate_key" ON "recurring_occurrence"("entryId", "dueDate");

-- AddForeignKey
ALTER TABLE "recurring_entry" ADD CONSTRAINT "recurring_entry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_entry" ADD CONSTRAINT "recurring_entry_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "bank_account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_entry" ADD CONSTRAINT "recurring_entry_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_entry" ADD CONSTRAINT "recurring_entry_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "merchant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_occurrence" ADD CONSTRAINT "recurring_occurrence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_occurrence" ADD CONSTRAINT "recurring_occurrence_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "recurring_entry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_occurrence" ADD CONSTRAINT "recurring_occurrence_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
