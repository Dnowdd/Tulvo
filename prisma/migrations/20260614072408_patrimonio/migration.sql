-- CreateTable
CREATE TABLE "net_worth_snapshot" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "accountsTotal" DECIMAL(14,2) NOT NULL,
    "investmentsTotal" DECIMAL(14,2) NOT NULL,
    "cardsDebt" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "net_worth_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "net_worth_snapshot_userId_date_idx" ON "net_worth_snapshot"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "net_worth_snapshot_userId_date_key" ON "net_worth_snapshot"("userId", "date");

-- AddForeignKey
ALTER TABLE "net_worth_snapshot" ADD CONSTRAINT "net_worth_snapshot_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
