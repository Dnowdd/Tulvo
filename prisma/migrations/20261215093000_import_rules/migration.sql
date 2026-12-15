CREATE TYPE "ImportRuleScope" AS ENUM ('all', 'bank', 'card');
CREATE TYPE "ImportRuleOperator" AS ENUM ('exact', 'contains');

ALTER TABLE "statement_import_identity" ADD COLUMN "sourceDescription" TEXT;

CREATE TABLE "import_rule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scope" "ImportRuleScope" NOT NULL DEFAULT 'all',
    "operator" "ImportRuleOperator" NOT NULL DEFAULT 'exact',
    "pattern" TEXT NOT NULL,
    "normalizedPattern" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT,
    "categoryId" TEXT,
    "merchantId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "import_rule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "import_rule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "import_rule_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "category"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "import_rule_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "merchant"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "import_rule_userId_scope_operator_normalizedPattern_key" ON "import_rule"("userId", "scope", "operator", "normalizedPattern");
CREATE INDEX "import_rule_userId_enabled_idx" ON "import_rule"("userId", "enabled");
CREATE INDEX "import_rule_categoryId_idx" ON "import_rule"("categoryId");
CREATE INDEX "import_rule_merchantId_idx" ON "import_rule"("merchantId");
