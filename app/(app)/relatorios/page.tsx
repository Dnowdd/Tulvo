import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { RelatoriosView } from "@/components/views/RelatoriosView";
import { getReport } from "@/lib/reports";
import { parseReportPeriod } from "@/lib/report-types";
import { getRecapYears } from "@/lib/recap";
import { parseRecapYear } from "@/lib/recap-math";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.title") };
}

export default async function RelatoriosPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const user = await requireUser();
  const period = parseReportPeriod((await searchParams).periodo);
  const [data, years] = await Promise.all([
    getReport(user.id, period, (await getLocale()) as Locale),
    getRecapYears(user.id),
  ]);
  return (
    <RelatoriosView
      data={data}
      period={period}
      recap={{ years, initial: parseRecapYear(undefined, years, new Date()) }}
    />
  );
}
