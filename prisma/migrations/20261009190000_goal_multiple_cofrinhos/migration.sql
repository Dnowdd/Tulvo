ALTER TABLE "cofrinho" ADD COLUMN "goalId" TEXT;

UPDATE "cofrinho" AS c SET "goalId" = g."id" FROM "goal" AS g WHERE g."cofrinhoId" = c."id";

ALTER TABLE "goal" DROP CONSTRAINT "goal_cofrinhoId_fkey";
DROP INDEX "goal_cofrinhoId_key";
ALTER TABLE "goal" DROP COLUMN "cofrinhoId";

CREATE INDEX "cofrinho_goalId_idx" ON "cofrinho"("goalId");
ALTER TABLE "cofrinho" ADD CONSTRAINT "cofrinho_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "goal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
