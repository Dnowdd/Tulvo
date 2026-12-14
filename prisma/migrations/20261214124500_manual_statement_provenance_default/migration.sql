ALTER TABLE "transaction" ALTER COLUMN "importOrigin" SET DEFAULT 'manual',
DROP CONSTRAINT "transaction_import_origin_check",
ADD CONSTRAINT "transaction_import_origin_check" CHECK ("importOrigin" IN ('manual', 'csv', 'pluggy'));

ALTER TABLE "card_expense" ALTER COLUMN "importOrigin" SET DEFAULT 'manual',
DROP CONSTRAINT "card_expense_import_origin_check",
ADD CONSTRAINT "card_expense_import_origin_check" CHECK ("importOrigin" IN ('manual', 'csv', 'pluggy'));
