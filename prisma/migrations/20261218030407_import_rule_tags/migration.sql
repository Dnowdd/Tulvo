-- CreateTable
CREATE TABLE "_ImportRuleToTag" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ImportRuleToTag_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_ImportRuleToTag_B_index" ON "_ImportRuleToTag"("B");

-- AddForeignKey
ALTER TABLE "_ImportRuleToTag" ADD CONSTRAINT "_ImportRuleToTag_A_fkey" FOREIGN KEY ("A") REFERENCES "import_rule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ImportRuleToTag" ADD CONSTRAINT "_ImportRuleToTag_B_fkey" FOREIGN KEY ("B") REFERENCES "tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;
