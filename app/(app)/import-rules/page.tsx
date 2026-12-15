import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ImportRules } from "@/components/import-rules/ImportRules";
import { listImportRules } from "@/lib/actions/import-rules";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("importRules");
  return { title: t("title") };
}

export default async function ImportRulesPage() {
  await requireUser();
  return <ImportRules initial={await listImportRules()} />;
}
