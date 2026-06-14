-- CreateEnum
CREATE TYPE "AssetClass" AS ENUM ('RENDA_FIXA', 'RENDA_VARIAVEL', 'FIIS', 'CRIPTO', 'OUTROS');

-- CreateTable
CREATE TABLE "holding" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "assetClass" "AssetClass" NOT NULL,
    "invested" DECIMAL(14,2) NOT NULL,
    "currentValue" DECIMAL(14,2) NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "holding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "holding_valuation" (
    "id" TEXT NOT NULL,
    "holdingId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "holding_valuation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "holding_userId_idx" ON "holding"("userId");

-- CreateIndex
CREATE INDEX "holding_valuation_holdingId_date_idx" ON "holding_valuation"("holdingId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "holding_valuation_holdingId_date_key" ON "holding_valuation"("holdingId", "date");

-- AddForeignKey
ALTER TABLE "holding" ADD CONSTRAINT "holding_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holding_valuation" ADD CONSTRAINT "holding_valuation_holdingId_fkey" FOREIGN KEY ("holdingId") REFERENCES "holding"("id") ON DELETE CASCADE ON UPDATE CASCADE;
