import { getLocale, getTranslations } from "next-intl/server";
import type { PluggySyncRunDto } from "@/lib/actions/pluggy-history";
import { parseDay } from "@/lib/dates";

const statusTone: Record<PluggySyncRunDto["status"], string> = {
  running: "bg-accent-soft text-accent-soft-text",
  success: "bg-pos-soft text-pos",
  partial: "bg-warn-soft text-text",
  failed: "bg-neg-soft text-neg",
  blocked: "bg-warn-soft text-text",
};

export async function PluggySyncRunInfo({ run, detailed = false }: { run: PluggySyncRunDto; detailed?: boolean }) {
  const [t, locale] = await Promise.all([getTranslations("pluggyHistory"), getLocale()]);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const time = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  });
  const period =
    run.fromDay && run.toDay
      ? run.fromDay === run.toDay
        ? date.format(parseDay(run.fromDay))
        : t("periodRange", { from: date.format(parseDay(run.fromDay)), to: date.format(parseDay(run.toDay)) })
      : t("unavailable");

  return (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-sm font-bold wrap-anywhere text-text">
          {run.sourceName}
          {run.sourceLast4 && (
            <span className="ml-2 text-xs font-medium whitespace-nowrap text-muted">•••• {run.sourceLast4}</span>
          )}
        </h2>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusTone[run.status]}`}>
          {t(`status.${run.status}`)}
        </span>
      </div>
      <dl className="mt-2 grid [grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-x-5 gap-y-2 text-xs">
        <div>
          <dt className="text-muted">{t("started")}</dt>
          <dd className="mt-0.5 text-text">
            <time dateTime={run.startedAt}>{time.format(new Date(run.startedAt))}</time>
          </dd>
        </div>
        <div>
          <dt className="text-muted">{t("triggerLabel")}</dt>
          <dd className="mt-0.5 text-text">{t(`trigger.${run.trigger}`)}</dd>
        </div>
        {detailed && (
          <>
            {run.trigger !== "consultation" && (
              <div>
                <dt className="text-muted">{t("period")}</dt>
                <dd className="mt-0.5 text-text">{period}</dd>
              </div>
            )}
            {run.finishedAt && (
              <div>
                <dt className="text-muted">{t("finished")}</dt>
                <dd className="mt-0.5 text-text">
                  <time dateTime={run.finishedAt}>{time.format(new Date(run.finishedAt))}</time>
                </dd>
              </div>
            )}
          </>
        )}
      </dl>
      {run.status !== "running" && run.trigger !== "consultation" && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-2.5 text-xs text-muted">
          <li>{t("count.added", { count: run.added })}</li>
          <li>{t("count.alreadyPresent", { count: run.alreadyPresent })}</li>
          <li>{t("count.review", { count: run.review })}</li>
        </ul>
      )}
    </div>
  );
}
