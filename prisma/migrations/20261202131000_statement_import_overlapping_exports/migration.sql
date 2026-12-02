DROP INDEX "statement_import_identity_transactionId_key";
CREATE INDEX "statement_import_identity_transactionId_idx" ON "statement_import_identity"("transactionId");
