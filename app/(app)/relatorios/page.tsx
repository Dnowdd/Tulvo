import type { Metadata } from "next";
import { RelatoriosView } from "@/components/views/RelatoriosView";
import { getReport } from "@/lib/reports";
import { parseReportPeriod } from "@/lib/report-types";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Relatórios",
};

export default async function RelatoriosPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>;
}) {
  const user = await requireUser();
  const period = parseReportPeriod((await searchParams).periodo);
  const data = await getReport(user.id, period);
  return <RelatoriosView data={data} period={period} />;
}
