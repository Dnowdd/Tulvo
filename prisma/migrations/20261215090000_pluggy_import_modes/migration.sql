CREATE TYPE "PluggyImportMode" AS ENUM ('consult', 'review', 'automatic');

ALTER TABLE "pluggy_link" ADD COLUMN "importMode" "PluggyImportMode";
