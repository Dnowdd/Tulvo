-- AlterTable
ALTER TABLE "pluggy_investment_link" ADD COLUMN     "movementsCheckedAt" TIMESTAMP(3),
ADD COLUMN     "movementsSnapshot" JSONB;

-- CreateTable
CREATE TABLE "pluggy_investment_movement_match" (
    "userId" TEXT NOT NULL,
    "holdingId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "investmentId" TEXT NOT NULL,
    "movementId" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pluggy_investment_movement_match_pkey" PRIMARY KEY ("holdingId","clientId","itemId","investmentId","movementId")
);

-- CreateIndex
CREATE UNIQUE INDEX "pluggy_investment_movement_match_transactionId_key" ON "pluggy_investment_movement_match"("transactionId");

-- CreateIndex
CREATE UNIQUE INDEX "pluggy_investment_movement_match_source_key" ON "pluggy_investment_movement_match"("userId", "clientId", "itemId", "investmentId", "movementId");

-- CreateIndex
CREATE UNIQUE INDEX "pluggy_investment_movement_match_transaction_owner_key" ON "pluggy_investment_movement_match"("transactionId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "transaction_id_userId_key" ON "transaction"("id", "userId");

-- AddForeignKey
ALTER TABLE "pluggy_investment_movement_match" ADD CONSTRAINT "pluggy_investment_movement_match_holdingId_userId_fkey" FOREIGN KEY ("holdingId", "userId") REFERENCES "holding"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pluggy_investment_movement_match" ADD CONSTRAINT "pluggy_investment_movement_match_transactionId_userId_fkey" FOREIGN KEY ("transactionId", "userId") REFERENCES "transaction"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

