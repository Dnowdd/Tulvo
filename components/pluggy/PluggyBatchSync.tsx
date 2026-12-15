"use client";

import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { syncPluggyConnectionBatch } from "@/lib/actions/pluggy-sync";
import { btn, card } from "@/lib/ui";

type BatchSuccess = Extract<Awaited<ReturnType<typeof syncPluggyConnectionBatch>>, { ok: true }>["data"];
type LinkResult = BatchSuccess["links"][number];
type Target = { itemId: string; retryLinkIds?: string[] };

export type ConnectionSyncProgress = {
  phase: "queued" | "syncing" | "complete" | "failed";
  links: LinkResult[];
  retry?: Target & { availableAt?: string | null };
  error?: string;
};

type BatchRun = { active: boolean; targets: Target[]; items: Record<string, ConnectionSyncProgress> };

export function usePluggyBatchSync(onComplete: () => void) {
  const t = useTranslations("pluggyConnections.batch");
  const inFlight = useRef(false);
  const [run, setRun] = useState<BatchRun | null>(null);

  async function start(targets: Target[], preserveResults = false) {
    if (inFlight.current || !targets.length) return;
    inFlight.current = true;
    setRun((previous) => {
      const items = preserveResults ? { ...previous?.items } : {};
      for (const { itemId } of targets) items[itemId] = { phase: "queued", links: items[itemId]?.links ?? [] };
      return { active: true, targets, items };
    });

    function update(itemId: string, next: (item: ConnectionSyncProgress) => ConnectionSyncProgress) {
      setRun((current) =>
        current ? { ...current, items: { ...current.items, [itemId]: next(current.items[itemId]) } } : current,
      );
    }

    try {
      for (const target of targets) {
        const { itemId } = target;
        update(itemId, (item) => ({ ...item, phase: "syncing" }));

        try {
          const result = await syncPluggyConnectionBatch(target);
          if (!result.ok) {
            update(itemId, (item) => ({
              ...item,
              phase: "failed",
              retry: result.retryable === false ? undefined : target,
              error: result.error,
            }));
            continue;
          }

          update(itemId, (item) => {
            const replacedIds = new Set(result.data.links.map(({ id }) => id));
            return {
              phase: "complete",
              links: [...item.links.filter(({ id }) => !replacedIds.has(id)), ...result.data.links],
              retry: result.data.retryLinkIds.length
                ? { itemId, retryLinkIds: result.data.retryLinkIds, availableAt: result.data.retryAt }
                : undefined,
            };
          });
        } catch {
          update(itemId, (item) => ({ ...item, phase: "failed", retry: target, error: t("failedRequest") }));
        }
      }
    } finally {
      setRun((current) => (current ? { ...current, active: false } : current));
      onComplete();
      inFlight.current = false;
    }
  }

  return { run, inFlight, start, clear: () => setRun(null) };
}

function needsAttention(item: ConnectionSyncProgress) {
  return item.phase === "failed" || item.links.some(({ status }) => status !== "success");
}

const connectionStatusColors = {
  queued: "bg-surface-2 text-text",
  syncing: "bg-surface-2 text-text",
  complete: "bg-pos-soft text-pos",
  failed: "bg-neg-soft text-neg",
  needsAttention: "bg-warn-soft text-text",
  needsReview: "bg-warn-soft text-text",
} as const;

export function PluggyBatchSummary({
  run,
  blocked,
  onRetry,
}: {
  run: BatchRun;
  blocked: boolean;
  onRetry: (targets: Target[]) => void;
}) {
  const t = useTranslations("pluggyConnections.batch");
  const format = useFormatter();
  const [readyThrough, setReadyThrough] = useState(() => Date.now());
  const total = run.targets.length;
  const completed = run.targets.filter(({ itemId }) => ["complete", "failed"].includes(run.items[itemId].phase)).length;
  const items = Object.values(run.items);
  const issues = items.filter(needsAttention).length;
  const retries = items.flatMap(({ retry }) => (retry ? [retry] : []));
  const retryAfter = Math.max(0, ...retries.map(({ availableAt }) => Date.parse(availableAt ?? "") || 0));
  const waitingForRetry = retryAfter > readyThrough;

  useEffect(() => {
    if (!waitingForRetry) return;
    const timer = window.setTimeout(() => setReadyThrough(retryAfter), Math.max(0, retryAfter - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryAfter, waitingForRetry]);

  return (
    <section className={`${card} grid min-w-0 gap-3`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Icon name="refresh" size={16} />
            {t(run.active ? "running" : issues ? "finishedWithIssues" : "finished")}
          </h2>
          <p role="status" className="mt-1 text-sm text-muted">
            {t("progress", { completed, total })}
            {!run.active && issues > 0 && <> · {t("connectionsWithIssues", { count: issues })}</>}
          </p>
        </div>
        {!run.active && retries.length > 0 && (
          <div className="grid gap-1">
            <button
              type="button"
              className={btn}
              disabled={blocked || waitingForRetry}
              onClick={() => onRetry(retries.map(({ itemId, retryLinkIds }) => ({ itemId, retryLinkIds })))}
            >
              <Icon name="repeat" size={15} />
              {t("retryFailed")}
            </button>
            {waitingForRetry && (
              <p className="text-xs text-muted">
                {t("retryAvailable", { time: format.dateTime(retryAfter, { timeStyle: "medium" }) })}
              </p>
            )}
          </div>
        )}
      </div>
      <progress
        aria-label={t("progressLabel")}
        className="h-2 w-full overflow-hidden rounded-full bg-surface-2 [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-accent [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-bar]:bg-surface-2 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-accent"
        max={total}
        value={completed}
      />
    </section>
  );
}

export function PluggyBatchConnectionStatus({ progress }: { progress: ConnectionSyncProgress }) {
  const t = useTranslations("pluggyConnections.batch");
  let label: keyof typeof connectionStatusColors = progress.phase;
  if (progress.phase === "complete") {
    if (needsAttention(progress)) label = "needsAttention";
    else if (progress.links.some((link) => "review" in link && link.review > 0)) label = "needsReview";
  }

  return (
    <div className="grid justify-items-start gap-1">
      <p className={`rounded-full px-2.5 py-1 text-xs font-semibold ${connectionStatusColors[label]}`}>
        {t(`connection.${label}`)}
      </p>
      {progress.error && <p className="text-sm wrap-anywhere text-neg">{progress.error}</p>}
    </div>
  );
}

export function PluggyBatchLinkStatus({ result }: { result: LinkResult }) {
  const t = useTranslations("pluggyConnections.batch");
  if ("error" in result) {
    return (
      <p className={`mt-1 text-xs wrap-anywhere ${result.status === "failed" ? "text-neg" : "text-muted"}`}>
        {result.error}
      </p>
    );
  }

  return (
    <ul className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted">
      <li>{t(result.status === "partial" ? "partial" : "added", { count: result.added })}</li>
      {result.review > 0 && <li className="font-semibold text-text">{t("review", { count: result.review })}</li>}
      {result.alreadyPresent > 0 && <li>{t("alreadyPresent", { count: result.alreadyPresent })}</li>}
    </ul>
  );
}
