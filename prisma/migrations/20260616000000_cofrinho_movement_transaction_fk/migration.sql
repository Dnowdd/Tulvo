ALTER TABLE "cofrinho_movement" ADD COLUMN "transactionId" TEXT;
ALTER TABLE "cofrinho_movement" ADD CONSTRAINT "cofrinho_movement_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "cofrinho_movement_transactionId_key" ON "cofrinho_movement"("transactionId");
