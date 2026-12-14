CREATE TABLE "pluggy_sync_run" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "linkId" TEXT,
    "bankAccountId" TEXT,
    "creditCardId" TEXT,
    "sourceName" TEXT NOT NULL,
    "sourceLast4" TEXT,
    "trigger" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "fromDay" DATE NOT NULL,
    "toDay" DATE NOT NULL,
    "added" INTEGER NOT NULL DEFAULT 0,
    "alreadyPresent" INTEGER NOT NULL DEFAULT 0,
    "review" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "issue" TEXT,
    "entries" JSONB,

    CONSTRAINT "pluggy_sync_run_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "pluggy_sync_run_destination_check" CHECK (num_nonnulls("bankAccountId", "creditCardId") = 1),
    CONSTRAINT "pluggy_sync_run_status_check" CHECK ("status" IN ('running', 'success', 'partial', 'failed', 'blocked')),
    CONSTRAINT "pluggy_sync_run_trigger_check" CHECK ("trigger" IN ('manual', 'automatic', 'initial'))
);

CREATE INDEX "pluggy_sync_run_userId_startedAt_id_idx" ON "pluggy_sync_run"("userId", "startedAt" DESC, "id" DESC);

CREATE INDEX "pluggy_sync_run_linkId_startedAt_idx" ON "pluggy_sync_run"("linkId", "startedAt" DESC);

ALTER TABLE "pluggy_sync_run" ADD CONSTRAINT "pluggy_sync_run_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "pluggy_sync_run" ADD CONSTRAINT "pluggy_sync_run_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "pluggy_link"("id") ON DELETE SET NULL ON UPDATE CASCADE;
