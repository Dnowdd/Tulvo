-- AlterTable
ALTER TABLE "recurring_entry" ADD COLUMN     "toAccountId" TEXT;

-- CreateIndex
CREATE INDEX "recurring_entry_toAccountId_idx" ON "recurring_entry"("toAccountId");

-- AddForeignKey
ALTER TABLE "recurring_entry" ADD CONSTRAINT "recurring_entry_toAccountId_fkey" FOREIGN KEY ("toAccountId") REFERENCES "bank_account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
