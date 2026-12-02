CREATE TABLE "statement_import_identity" (
    "accountId" TEXT NOT NULL,
    "fingerprint" VARCHAR(64) NOT NULL,
    "externalId" VARCHAR(255),
    "transactionId" TEXT NOT NULL,
    CONSTRAINT "statement_import_identity_pkey" PRIMARY KEY ("accountId", "fingerprint")
);

CREATE UNIQUE INDEX "statement_import_identity_transactionId_key" ON "statement_import_identity"("transactionId");
CREATE UNIQUE INDEX "statement_import_identity_accountId_externalId_key" ON "statement_import_identity"("accountId", "externalId");

ALTER TABLE "statement_import_identity" ADD CONSTRAINT "statement_import_identity_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "bank_account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "statement_import_identity" ADD CONSTRAINT "statement_import_identity_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
