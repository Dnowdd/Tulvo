ALTER TABLE "pluggy_settings" ADD COLUMN     "loansCheckedAt" TIMESTAMP(3),
ADD COLUMN     "loansSnapshot" JSONB;

CREATE TABLE "pluggy_loan_link" (
    "debtId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "loanSnapshot" JSONB NOT NULL,
    "lastObservedAt" TIMESTAMP(3),

    CONSTRAINT "pluggy_loan_link_pkey" PRIMARY KEY ("debtId")
);

CREATE UNIQUE INDEX "pluggy_loan_link_debtId_userId_key" ON "pluggy_loan_link"("debtId", "userId");

CREATE UNIQUE INDEX "pluggy_loan_link_userId_clientId_itemId_loanId_key" ON "pluggy_loan_link"("userId", "clientId", "itemId", "loanId");

CREATE UNIQUE INDEX "debt_id_userId_key" ON "debt"("id", "userId");

ALTER TABLE "pluggy_loan_link" ADD CONSTRAINT "pluggy_loan_link_debtId_userId_fkey" FOREIGN KEY ("debtId", "userId") REFERENCES "debt"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "pluggy_loan_link" ADD CONSTRAINT "pluggy_loan_link_userId_fkey" FOREIGN KEY ("userId") REFERENCES "pluggy_settings"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
