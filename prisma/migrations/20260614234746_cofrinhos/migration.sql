-- CreateEnum
CREATE TYPE "CofrinhoMovementKind" AS ENUM ('GUARDAR', 'RESGATAR');

-- AlterTable
ALTER TABLE "goal" ADD COLUMN     "cofrinhoId" TEXT;

-- CreateTable
CREATE TABLE "cofrinho" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "target" DECIMAL(14,2),
    "rule" TEXT,
    "icon" TEXT NOT NULL DEFAULT 'coin',
    "hue" INTEGER NOT NULL DEFAULT 256,
    "balance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cofrinho_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cofrinho_movement" (
    "id" TEXT NOT NULL,
    "cofrinhoId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "date" DATE NOT NULL,
    "kind" "CofrinhoMovementKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cofrinho_movement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cofrinho_userId_idx" ON "cofrinho"("userId");

-- CreateIndex
CREATE INDEX "cofrinho_movement_cofrinhoId_date_idx" ON "cofrinho_movement"("cofrinhoId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "goal_cofrinhoId_key" ON "goal"("cofrinhoId");

-- AddForeignKey
ALTER TABLE "goal" ADD CONSTRAINT "goal_cofrinhoId_fkey" FOREIGN KEY ("cofrinhoId") REFERENCES "cofrinho"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cofrinho" ADD CONSTRAINT "cofrinho_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cofrinho_movement" ADD CONSTRAINT "cofrinho_movement_cofrinhoId_fkey" FOREIGN KEY ("cofrinhoId") REFERENCES "cofrinho"("id") ON DELETE CASCADE ON UPDATE CASCADE;
