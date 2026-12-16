import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PluggyInternationalAccounts } from "@/components/contas/PluggyInternationalAccounts";
import { loadPluggyInternational } from "@/lib/actions/pluggy-international";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pluggyInternational"))("title") };
}

export default async function InternationalAccountsPage() {
  return <PluggyInternationalAccounts result={await loadPluggyInternational()} />;
}
