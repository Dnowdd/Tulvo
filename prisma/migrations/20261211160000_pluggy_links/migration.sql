CREATE TABLE "pluggy_link" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "last4" TEXT,
    "bankAccountId" TEXT,
    "creditCardId" TEXT,
    "autoSync" BOOLEAN NOT NULL DEFAULT false,
    "importFrom" DATE NOT NULL,
    "lastSyncedAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "providerUpdatedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastResult" JSONB,
    "pendingReview" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pluggy_link_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "pluggy_link_destination_check" CHECK (num_nonnulls("bankAccountId", "creditCardId") = 1)
);

CREATE TABLE "pluggy_card_transaction" (
    "creditCardId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "cardExpenseId" TEXT,

    CONSTRAINT "pluggy_card_transaction_pkey" PRIMARY KEY ("creditCardId", "externalId")
);

CREATE TABLE "pluggy_bank_ignored" (
    "bankAccountId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,

    CONSTRAINT "pluggy_bank_ignored_pkey" PRIMARY KEY ("bankAccountId", "externalId")
);

CREATE UNIQUE INDEX "pluggy_link_userId_providerAccountId_key" ON "pluggy_link"("userId", "providerAccountId");
CREATE UNIQUE INDEX "pluggy_link_bankAccountId_key" ON "pluggy_link"("bankAccountId");
CREATE UNIQUE INDEX "pluggy_link_creditCardId_key" ON "pluggy_link"("creditCardId");
CREATE UNIQUE INDEX "pluggy_card_transaction_cardExpenseId_key" ON "pluggy_card_transaction"("cardExpenseId");

ALTER TABLE "pluggy_link" ADD CONSTRAINT "pluggy_link_userId_fkey" FOREIGN KEY ("userId") REFERENCES "pluggy_settings"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pluggy_link" ADD CONSTRAINT "pluggy_link_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "bank_account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pluggy_link" ADD CONSTRAINT "pluggy_link_creditCardId_fkey" FOREIGN KEY ("creditCardId") REFERENCES "credit_card"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pluggy_card_transaction" ADD CONSTRAINT "pluggy_card_transaction_creditCardId_fkey" FOREIGN KEY ("creditCardId") REFERENCES "credit_card"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pluggy_card_transaction" ADD CONSTRAINT "pluggy_card_transaction_cardExpenseId_fkey" FOREIGN KEY ("cardExpenseId") REFERENCES "card_expense"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "pluggy_bank_ignored" ADD CONSTRAINT "pluggy_bank_ignored_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "bank_account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
