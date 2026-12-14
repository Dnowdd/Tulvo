import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PluggySyncEntries } from "@/components/pluggy/PluggySyncEntries";
import { PluggySyncRunInfo } from "@/components/pluggy/PluggySyncRunInfo";
import { PluggySyncUndo } from "@/components/pluggy/PluggySyncUndo";
import { Icon } from "@/components/ui/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import { loadPluggySyncRun } from "@/lib/actions/pluggy-history";
import { requireUser } from "@/lib/session";
import { btn, card, page } from "@/lib/ui";
import { historyHref, historyQuery, type HistoryParams } from "../navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pluggyHistory");
  return { title: t("detailTitle") };
}

export default async function PluggySyncRunPage({
  params,
  searchParams,
}: {
  params: Promise<{ runId: string }>;
  searchParams: Promise<HistoryParams>;
}) {
  await requireUser();
  const [{ runId }, queryParams, t, issueText] = await Promise.all([
    params,
    searchParams,
    getTranslations("pluggyHistory"),
    getTranslations("pluggy.links.syncIssue"),
  ]);
  const query = historyQuery(queryParams);
  const result = await loadPluggySyncRun(runId);
  const run = result.ok ? result.data : null;
  const explanation = run?.error ?? (run?.issue ? issueText(run.issue) : null);

  return (
    <div className={`${page} !max-w-5xl`}>
      <PageHeader title={t("detailTitle")}>
        <Link className={btn} href={historyHref(query)}>
          <span aria-hidden="true" className="rotate-180">
            <Icon name="chevron" size={15} />
          </span>
          {t("backToHistory")}
        </Link>
        {run && (run.status === "success" || run.status === "partial") && (
          <PluggySyncUndo key={run.id} runId={run.id} />
        )}
      </PageHeader>
      {!result.ok ? (
        <p className={`${card} text-sm text-neg`} role="alert">
          {result.error}
        </p>
      ) : (
        run && (
          <>
            <section className={`${card} gap-3 !p-4 sm:!p-5`}>
              <PluggySyncRunInfo run={run} detailed />
              {explanation && <p className="rounded-field bg-surface-2 p-3 text-sm text-muted">{explanation}</p>}
              {run.linkId && run.linkId !== query.linkId && (
                <Link
                  className={`${btn} self-start`}
                  href={historyHref({ ...query, cursor: undefined, linkId: run.linkId })}
                >
                  {t("sameConnection")}
                </Link>
              )}
            </section>
            <PluggySyncEntries
              key={run.id}
              entries={run.entries}
              entryCount={run.entryCount}
              entriesTruncated={run.entriesTruncated}
              bankAccountId={run.bankAccountId}
              creditCardId={run.creditCardId}
            />
          </>
        )
      )}
    </div>
  );
}
