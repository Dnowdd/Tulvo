ALTER TABLE "pluggy_settings" ADD COLUMN "savingsSnapshot" JSONB,
ADD COLUMN "savingsCheckedAt" TIMESTAMP(3);

ALTER TABLE "pluggy_link" ADD COLUMN "cardSnapshot" JSONB;
