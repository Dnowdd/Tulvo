-- CreateEnum
CREATE TYPE "DebtKind" AS ENUM ('A_RECEBER', 'A_PAGAR');

-- CreateTable
CREATE TABLE "debt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "DebtKind" NOT NULL,
    "counterpart" TEXT NOT NULL,
    "description" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "dueDate" DATE,
    "settledAt" TIMESTAMP(3),
    "settleTransactionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "debt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "debt_userId_settledAt_idx" ON "debt"("userId", "settledAt");

-- AddForeignKey
ALTER TABLE "debt" ADD CONSTRAINT "debt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
