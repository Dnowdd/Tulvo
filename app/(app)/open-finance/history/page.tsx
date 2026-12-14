import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PluggySyncRunInfo } from "@/components/pluggy/PluggySyncRunInfo";
import { Icon } from "@/components/ui/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import { listPluggySyncRuns } from "@/lib/actions/pluggy-history";
import { requireUser } from "@/lib/session";
import { btn, card, page } from "@/lib/ui";
import { historyHref, historyQuery, type HistoryParams } from "./navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pluggyHistory");
  return { title: t("title") };
}

export default async function PluggyHistoryPage({ searchParams }: { searchParams: Promise<HistoryParams> }) {
  await requireUser();
  const query = historyQuery(await searchParams);
  const [t, coverageText, result] = await Promise.all([
    getTranslations("pluggyHistory"),
    getTranslations("pluggyCoverage"),
    listPluggySyncRuns({ cursor: query.cursor, linkId: query.linkId }),
  ]);
  const data = result.ok ? result.data : null;
  const fromCards = query.from === "cards";

  return (
    <div className={`${page} !max-w-5xl`}>
      <PageHeader title={t("title")} sub={t("description")}>
        <Link className={btn} href={fromCards ? "/cartoes" : "/contas"}>
          <span aria-hidden="true" className="rotate-180">
            <Icon name="chevron" size={15} />
          </span>
          {t(fromCards ? "backToCards" : "backToAccounts")}
        </Link>
        <Link className={btn} href={{ pathname: "/open-finance/coverage", query: { origin: "history" } }}>
          <Icon name="calendar" size={15} />
          {coverageText("title")}
        </Link>
      </PageHeader>

      {query.linkId && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted">{t("filtered")}</p>
          <Link className={btn} href={historyHref({ from: query.from, linkId: undefined, cursor: undefined })}>
            {t("showAll")}
          </Link>
        </div>
      )}
      {!result.ok ? (
        <p className={`${card} text-sm text-neg`} role="alert">
          {result.error}
        </p>
      ) : data?.runs.length ? (
        <ol className="grid gap-3">
          {data.runs.map((run) => (
            <li key={run.id} className={`${card} !p-4 sm:!p-5`}>
              <div className="flex flex-wrap gap-x-5 gap-y-3">
                <PluggySyncRunInfo run={run} />
                <Link href={historyHref(query, run.id)} className={`${btn} self-start max-sm:w-full`} prefetch={false}>
                  {t("viewDetails")}
                  <Icon name="chevron" size={14} />
                </Link>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <section className={`${card} items-start gap-2`}>
          <h2 className="font-semibold">{t(query.cursor ? "noOlderRuns" : "empty.title")}</h2>
          {!query.cursor && <p className="text-sm text-muted">{t("empty.description")}</p>}
        </section>
      )}
      {(query.cursor || data?.nextCursor) && (
        <nav aria-label={t("pagination")} className="flex flex-wrap items-center gap-2 pb-1">
          {query.cursor && (
            <Link href={historyHref({ ...query, cursor: undefined })} className={btn}>
              {t("mostRecent")}
            </Link>
          )}
          {data?.nextCursor && (
            <Link href={historyHref({ ...query, cursor: data.nextCursor })} className={btn}>
              {t("older")}
              <Icon name="chevron" size={14} />
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
