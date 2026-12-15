ALTER TABLE "pluggy_link" ADD COLUMN "billReconciliationSnapshot" JSONB,
ADD COLUMN "billReconciliationCheckedAt" TIMESTAMP(3);
