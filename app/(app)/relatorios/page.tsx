import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { RelatoriosView } from "@/components/views/RelatoriosView";
import { getReport } from "@/lib/reports";
import { parseReportPeriod } from "@/lib/report-types";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.title") };
}

export default async function RelatoriosPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const user = await requireUser();
  const period = parseReportPeriod((await searchParams).periodo);
  const data = await getReport(user.id, period, (await getLocale()) as Locale);
  return <RelatoriosView data={data} period={period} />;
}
