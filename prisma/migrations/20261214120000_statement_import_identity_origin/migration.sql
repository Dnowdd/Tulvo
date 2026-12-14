ALTER TABLE "statement_import_identity" ADD COLUMN "origin" TEXT;

ALTER TABLE "statement_import_identity" ADD CONSTRAINT "statement_import_identity_origin_check" CHECK ("origin" IN ('csv', 'pluggy'));
