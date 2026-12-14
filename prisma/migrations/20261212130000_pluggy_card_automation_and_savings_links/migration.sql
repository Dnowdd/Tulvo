ALTER TABLE "pluggy_link" ADD COLUMN "autoImportCard" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "pluggy_card_transaction" ADD COLUMN "sourceVersion" TEXT,
ADD COLUMN "sourcePluggyId" TEXT;

CREATE UNIQUE INDEX "pluggy_card_transaction_creditCardId_sourcePluggyId_key" ON "pluggy_card_transaction"("creditCardId", "sourcePluggyId");

CREATE UNIQUE INDEX "cofrinho_id_userId_key" ON "cofrinho"("id", "userId");

CREATE TABLE "pluggy_savings_link" (
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "investmentId" TEXT NOT NULL,
    "investmentName" TEXT,
    "cofrinhoId" TEXT NOT NULL,

    CONSTRAINT "pluggy_savings_link_pkey" PRIMARY KEY ("userId","itemId","investmentId")
);

CREATE INDEX "pluggy_savings_link_cofrinhoId_userId_idx" ON "pluggy_savings_link"("cofrinhoId", "userId");

ALTER TABLE "pluggy_savings_link" ADD CONSTRAINT "pluggy_savings_link_userId_fkey" FOREIGN KEY ("userId") REFERENCES "pluggy_settings"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "pluggy_savings_link" ADD CONSTRAINT "pluggy_savings_link_cofrinhoId_userId_fkey" FOREIGN KEY ("cofrinhoId", "userId") REFERENCES "cofrinho"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE;
