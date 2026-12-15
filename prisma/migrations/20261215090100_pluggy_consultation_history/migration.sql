ALTER TABLE "pluggy_sync_run"
DROP CONSTRAINT "pluggy_sync_run_trigger_check",
ADD CONSTRAINT "pluggy_sync_run_trigger_check" CHECK ("trigger" IN ('manual', 'automatic', 'initial', 'consultation'));
