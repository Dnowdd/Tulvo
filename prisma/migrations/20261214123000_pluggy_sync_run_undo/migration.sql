ALTER TABLE "pluggy_sync_run" ADD COLUMN "undoneAt" TIMESTAMP(3),
ADD COLUMN "undoResult" JSONB;
