-- CreateTable
CREATE TABLE "credit_card" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "last4" TEXT,
    "credit_limit" DECIMAL(14,2) NOT NULL,
    "closingDay" INTEGER NOT NULL,
    "dueDay" INTEGER NOT NULL,
    "hue" INTEGER NOT NULL DEFAULT 256,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "credit_card_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "card_expense" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "categoryId" TEXT,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "date" DATE NOT NULL,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "card_expense_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "credit_card_userId_idx" ON "credit_card"("userId");

-- CreateIndex
CREATE INDEX "card_expense_userId_idx" ON "card_expense"("userId");

-- CreateIndex
CREATE INDEX "card_expense_cardId_paidAt_idx" ON "card_expense"("cardId", "paidAt");

-- AddForeignKey
ALTER TABLE "credit_card" ADD CONSTRAINT "credit_card_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_expense" ADD CONSTRAINT "card_expense_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_expense" ADD CONSTRAINT "card_expense_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "credit_card"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_expense" ADD CONSTRAINT "card_expense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
