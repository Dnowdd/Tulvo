-- CreateTable
CREATE TABLE "ai_settings" (
    "userId" TEXT NOT NULL,
    "model" TEXT NOT NULL DEFAULT 'claude-haiku-5-5',
    "apiKeyEncrypted" TEXT,
    "apiKeyHint" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_settings_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "ai_settings" ADD CONSTRAINT "ai_settings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
