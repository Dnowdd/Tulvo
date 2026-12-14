import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PluggyCoverage } from "@/components/pluggy/PluggyCoverage";
import { getPluggyStatementCoverage } from "@/lib/actions/pluggy-coverage";
import { requireUser } from "@/lib/session";

type SearchParams = Record<string, string | string[] | undefined>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pluggyCoverage");
  return { title: t("title") };
}

export default async function PluggyCoveragePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser();
  const query = await searchParams;
  const requested =
    query.from || query.to
      ? {
          from: typeof query.from === "string" ? query.from.slice(0, 16) : "",
          to: typeof query.to === "string" ? query.to.slice(0, 16) : "",
        }
      : undefined;
  const linkId = typeof query.linkId === "string" && /^[\w-]{1,100}$/.test(query.linkId) ? query.linkId : undefined;
  const data = await getPluggyStatementCoverage(requested).catch(() => null);

  return <PluggyCoverage data={data} linkId={linkId} fromHistory={query.origin === "history"} />;
}
