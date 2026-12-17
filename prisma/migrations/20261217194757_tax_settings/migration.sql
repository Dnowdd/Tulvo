-- CreateTable
CREATE TABLE "tax_settings" (
    "userId" TEXT NOT NULL,
    "healthCategoryIds" TEXT[],
    "educationCategoryIds" TEXT[],
    "providerTaxIds" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tax_settings_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "tax_settings" ADD CONSTRAINT "tax_settings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
