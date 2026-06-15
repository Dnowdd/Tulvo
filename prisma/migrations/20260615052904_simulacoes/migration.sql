-- CreateTable
CREATE TABLE "saved_simulation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_simulation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saved_simulation_userId_kind_idx" ON "saved_simulation"("userId", "kind");

-- AddForeignKey
ALTER TABLE "saved_simulation" ADD CONSTRAINT "saved_simulation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
