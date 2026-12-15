CREATE TYPE "CardAdjustmentKind" AS ENUM ('refund', 'fee');

ALTER TABLE "card_expense"
ADD COLUMN "adjustmentKind" "CardAdjustmentKind",
ADD COLUMN "originalExpenseId" TEXT,
ADD CONSTRAINT "card_expense_adjustment_sign_check" CHECK (
  ("adjustmentKind" IS NULL AND "originalExpenseId" IS NULL) OR
  ("adjustmentKind" IS NOT NULL AND "adjustmentKind" = 'refund' AND "originalExpenseId" IS NOT NULL AND "originalExpenseId" <> "id" AND "amount" < 0) OR
  ("adjustmentKind" IS NOT NULL AND "adjustmentKind" = 'fee' AND "originalExpenseId" IS NULL AND "amount" > 0)
);

CREATE UNIQUE INDEX "card_expense_id_userId_cardId_key" ON "card_expense"("id", "userId", "cardId");
CREATE INDEX "card_expense_originalExpenseId_idx" ON "card_expense"("originalExpenseId");

ALTER TABLE "card_expense" ADD CONSTRAINT "card_expense_originalExpenseId_userId_cardId_fkey"
FOREIGN KEY ("originalExpenseId", "userId", "cardId") REFERENCES "card_expense"("id", "userId", "cardId")
ON DELETE NO ACTION ON UPDATE CASCADE;
