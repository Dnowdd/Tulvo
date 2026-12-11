-- CreateTable
CREATE TABLE "pluggy_settings" (
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientSecretEncrypted" TEXT NOT NULL,
    "itemIds" TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pluggy_settings_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "pluggy_settings" ADD CONSTRAINT "pluggy_settings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
