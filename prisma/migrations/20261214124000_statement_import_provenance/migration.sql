ALTER TABLE "transaction" ADD COLUMN "importOrigin" TEXT,
ADD CONSTRAINT "transaction_import_origin_check" CHECK ("importOrigin" IN ('csv', 'pluggy'));

ALTER TABLE "card_expense" ADD COLUMN "importOrigin" TEXT,
ADD CONSTRAINT "card_expense_import_origin_check" CHECK ("importOrigin" IN ('csv', 'pluggy'));

ALTER TABLE "statement_import_identity" ADD COLUMN "linkedAt" TIMESTAMP(3),
ADD COLUMN "matchReason" TEXT,
ADD CONSTRAINT "statement_import_identity_match_reason_check" CHECK ("matchReason" IN ('created', 'automatic', 'manual', 'transfer', 'split'));

ALTER TABLE "statement_import_identity" ALTER COLUMN "linkedAt" SET DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "pluggy_card_transaction" ADD COLUMN "linkedAt" TIMESTAMP(3),
ADD COLUMN "matchReason" TEXT,
ADD CONSTRAINT "pluggy_card_transaction_match_reason_check" CHECK ("matchReason" IN ('created', 'automatic', 'manual', 'transfer', 'split'));

ALTER TABLE "pluggy_card_transaction" ALTER COLUMN "linkedAt" SET DEFAULT CURRENT_TIMESTAMP;
