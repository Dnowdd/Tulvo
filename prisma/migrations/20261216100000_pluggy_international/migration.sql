ALTER TABLE "pluggy_settings" ADD COLUMN     "internationalCheckedAt" TIMESTAMP(3),
ADD COLUMN     "internationalSnapshot" JSONB;

CREATE TABLE "pluggy_international_rate" (
    "userId" TEXT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "rate" DECIMAL(18,8) NOT NULL,
    "quotedOn" DATE NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pluggy_international_rate_pkey" PRIMARY KEY ("userId","currency")
);

ALTER TABLE "pluggy_international_rate" ADD CONSTRAINT "pluggy_international_rate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "pluggy_settings"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
