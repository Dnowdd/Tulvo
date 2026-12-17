import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { ImpostoRendaView } from "@/components/views/ImpostoRendaView";
import { requireUser } from "@/lib/session";
import { getTaxReport } from "@/lib/tax-report";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("tax");
  return { title: t("meta.title") };
}

export default async function ImpostoRendaPage({ searchParams }: { searchParams: Promise<{ ano?: string }> }) {
  const user = await requireUser();
  const data = await getTaxReport(user.id, (await searchParams).ano, (await getLocale()) as Locale);
  return <ImpostoRendaView data={data} />;
}
