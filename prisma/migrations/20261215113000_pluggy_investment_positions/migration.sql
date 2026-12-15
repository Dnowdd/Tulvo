ALTER TABLE "pluggy_settings" ADD COLUMN "investmentPositionsSnapshot" JSONB,
ADD COLUMN "investmentPositionsCheckedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "holding_id_userId_key" ON "holding"("id", "userId");

CREATE TABLE "pluggy_investment_link" (
    "holdingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "investmentId" TEXT NOT NULL,
    "investmentName" TEXT NOT NULL,
    "useBankValue" BOOLEAN NOT NULL DEFAULT false,
    "bankValue" DECIMAL(14,2),
    "bankDay" DATE,
    "bankObservedAt" TIMESTAMP(3),
    CONSTRAINT "pluggy_investment_link_pkey" PRIMARY KEY ("holdingId"),
    CONSTRAINT "pluggy_investment_link_holdingId_userId_fkey" FOREIGN KEY ("holdingId", "userId") REFERENCES "holding"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "pluggy_investment_link_userId_fkey" FOREIGN KEY ("userId") REFERENCES "pluggy_settings"("userId") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "pluggy_investment_link_holdingId_userId_key" ON "pluggy_investment_link"("holdingId", "userId");
CREATE UNIQUE INDEX "pluggy_investment_link_userId_itemId_investmentId_key" ON "pluggy_investment_link"("userId", "itemId", "investmentId");

CREATE TABLE "pluggy_investment_valuation" (
    "holdingId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "investmentId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    CONSTRAINT "pluggy_investment_valuation_pkey" PRIMARY KEY ("holdingId", "itemId", "investmentId", "date"),
    CONSTRAINT "pluggy_investment_valuation_holdingId_fkey" FOREIGN KEY ("holdingId") REFERENCES "holding"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "pluggy_investment_valuation_holdingId_date_idx" ON "pluggy_investment_valuation"("holdingId", "date");
