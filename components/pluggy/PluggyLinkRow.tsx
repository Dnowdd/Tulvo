"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { PluggyCardReview } from "@/components/pluggy/PluggyCardReview";
import { PluggyHistoricalPreview } from "@/components/pluggy/PluggyHistoricalPreview";
import { listPluggyLinks, removePluggyLink, updatePluggyLink } from "@/lib/actions/pluggy-links";
import { syncPluggyLink } from "@/lib/actions/pluggy-sync";
import { pluggyImportModes, type PluggyImportMode } from "@/lib/pluggy/import-mode";
import { btn, btnAccent, link as linkClass } from "@/lib/ui";

export type LinkedSource = Extract<Awaited<ReturnType<typeof listPluggyLinks>>, { ok: true }>["data"][number];
type Operation =
  | { type: "sync" }
  | { type: "disconnect" }
  | { type: "toggle"; next: boolean }
  | { type: "importMode"; next: PluggyImportMode };
const modeIcons = { consult: "search", review: "list", automatic: "check" } as const;

export function PluggyLinkRow({
  item,
  configured,
  onConnect,
  onBankReview,
}: {
  item?: LinkedSource;
  configured: boolean;
  onConnect: (trigger: HTMLButtonElement) => void;
  onBankReview?: (linkId: string, trigger: HTMLButtonElement) => void;
}) {
  const t = useTranslations("pluggy.links");
  const tc = useTranslations("common.actions");
  const format = useFormatter();
  const toast = useToast();
  const router = useRouter();
  const controlId = useId();
  const historyTrigger = useRef<HTMLButtonElement | null>(null);
  const [mode, setMode] = useState<"settings" | "disconnect" | "review" | "history" | null>(null);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = operation !== null;

  if (!item) {
    return (
      <div className="mt-3 flex border-t border-border pt-3">
        {configured ? (
          <button type="button" className={linkClass} onClick={(event) => onConnect(event.currentTarget)}>
            <Icon name="plug" size={14} />
            {t("connect")}
          </button>
        ) : (
          <Link href="/conta#meu-pluggy" className={linkClass}>
            <Icon name="plug" size={14} />
            {t("setup")}
          </Link>
        )}
      </div>
    );
  }

  const current = item;
  async function run(action: Operation, trigger?: HTMLButtonElement) {
    if (busy) return;
    setOperation(action);
    setError(null);
    try {
      if (action.type === "sync") {
        const result = await syncPluggyLink(current.id);
        if (!result.ok) setError(result.error);
        else if (current.importMode === "consult") toast(t("syncControls.consulted"));
        else if (current.bankAccountId && current.initialReview && result.data.review > 0 && trigger && onBankReview) {
          onBankReview(current.id, trigger);
        } else if (current.creditCardId && current.initialReview && result.data.review > 0) {
          setMode("review");
        } else toast(t("syncResult", { ...result.data }));
      } else {
        const result = await (action.type === "disconnect"
          ? removePluggyLink(current.id)
          : updatePluggyLink(
              action.type === "importMode"
                ? { id: current.id, importMode: action.next }
                : { id: current.id, autoSync: action.next },
            ));
        if (!result.ok) setError(result.error);
        else {
          toast(t(action.type === "disconnect" ? "unlinked" : "saved"));
          if (action.type === "disconnect") setMode(null);
        }
      }
      router.refresh();
    } catch {
      setError(t("requestFailed"));
    } finally {
      setOperation(null);
    }
  }

  const formatStamp = (stamp: string) => format.dateTime(new Date(stamp), { dateStyle: "medium", timeStyle: "short" });
  const { lastResult, lastSyncIssue } = current;
  const lastFailedAttempt =
    (current.lastError || lastSyncIssue) && current.lastAttemptAt !== current.lastSyncedAt
      ? current.lastAttemptAt
      : null;
  const visibleError =
    error && error !== current.lastError ? error : lastSyncIssue === "reconnect" ? null : current.lastError;
  const reviewUrl = current.bankAccountId
    ? `/extrato?${new URLSearchParams({ conta: current.bankAccountId, importar: "1", pluggyReview: current.id })}`
    : null;

  function openSettings() {
    setError(null);
    setMode("settings");
  }

  function finishHistory(review: number) {
    setMode(null);
    toast(t("historyPreview.staged", { count: review }));
    if (review > 0) {
      if (current.bankAccountId && onBankReview && historyTrigger.current)
        onBankReview(current.id, historyTrigger.current);
      else if (reviewUrl) {
        router.push(reviewUrl);
        return;
      } else if (current.creditCardId) setMode("review");
    }
    router.refresh();
  }

  return (
    <div className="mt-4 rounded-field bg-surface-2 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
            <Icon name="plug" size={15} />
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">
              {current.name}
              {current.last4 && ` · •••• ${current.last4}`}
            </div>
            <p className="mt-0.5 text-xs text-muted">
              {t(`syncControls.mode.${current.importMode}`)} ·{" "}
              {t(current.autoSync ? "syncControls.scheduled" : "syncControls.paused")}
            </p>
          </div>
        </div>
        <button type="button" className={`${linkClass} disabled:opacity-55`} onClick={openSettings} disabled={busy}>
          {t("manage")}
        </button>
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-xs">
        <div>
          <dt className="text-muted">{t("lastSync")}</dt>
          <dd className="mt-0.5 font-semibold">
            {current.lastSyncedAt ? (
              <time dateTime={current.lastSyncedAt}>{formatStamp(current.lastSyncedAt)}</time>
            ) : (
              t("neverSynced")
            )}
          </dd>
        </div>
        <div>
          <dt className="text-muted">{t("bankUpdated")}</dt>
          <dd className="mt-0.5 font-semibold">
            {current.providerUpdatedAt ? (
              <time dateTime={current.providerUpdatedAt}>{formatStamp(current.providerUpdatedAt)}</time>
            ) : (
              t("bankTimestampUnavailable")
            )}
          </dd>
        </div>
        {lastFailedAttempt && (
          <div>
            <dt className="text-muted">{t("lastAttempt")}</dt>
            <dd className="mt-0.5 font-semibold">
              <time dateTime={lastFailedAttempt}>{formatStamp(lastFailedAttempt)}</time>
            </dd>
          </div>
        )}
      </dl>
      {lastResult && current.importMode !== "consult" && (
        <div className="mt-3 border-t border-border/70 pt-2.5 text-xs">
          <p className="font-semibold">{t("latestResult.title")}</p>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-muted">
            <li>{t("latestResult.added", { count: lastResult.added })}</li>
            {lastResult.alreadyPresent !== undefined && (
              <li>{t("latestResult.alreadyPresent", { count: lastResult.alreadyPresent })}</li>
            )}
            <li>{t("latestResult.review", { count: lastResult.review })}</li>
          </ul>
        </div>
      )}
      {current.autoSync && current.initialReview && current.importMode !== "consult" && (
        <p className="mt-2.5 text-xs text-muted">{t("automaticAfterReview")}</p>
      )}
      {lastSyncIssue && (
        <div className="mt-3 rounded-field border border-warn/25 bg-warn-soft px-3 py-2.5 text-xs">
          <p role="status" className="flex items-start gap-1.5 font-semibold">
            <span className="shrink-0 text-warn">
              <Icon name="help" size={14} />
            </span>
            {t(`syncIssue.${lastSyncIssue}`)}
          </p>
          {lastSyncIssue === "reconnect" && (
            <div className="mt-1 flex flex-wrap gap-1">
              <a href="https://meu.pluggy.ai" target="_blank" rel="noreferrer" className={linkClass}>
                {t("openMeuPluggy")}
                <Icon name="external" size={12} />
              </a>
              {configured && (
                <Link href="/conta#meu-pluggy" className={linkClass}>
                  {t("reconnect")}
                </Link>
              )}
            </div>
          )}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1">
        {configured ? (
          <button
            type="button"
            className={linkClass}
            disabled={busy}
            onClick={(event) => void run({ type: "sync" }, event.currentTarget)}
          >
            <Icon name="refresh" size={14} />
            {operation?.type === "sync"
              ? t("syncing")
              : t(current.importMode === "consult" ? "syncControls.consultNow" : "sync")}
          </button>
        ) : (
          <Link href="/conta#meu-pluggy" className={linkClass}>
            {t("reconnect")}
          </Link>
        )}
        {configured && (
          <button
            type="button"
            className={`${linkClass} disabled:opacity-55`}
            disabled={busy}
            onClick={(event) => {
              historyTrigger.current = event.currentTarget;
              setMode("history");
            }}
          >
            <Icon name="calendar" size={14} />
            {t("historyPreview.open")}
          </button>
        )}
        {current.pendingReview > 0 &&
          (current.bankAccountId && onBankReview ? (
            <button
              type="button"
              className={`${linkClass} text-accent-soft-text`}
              onClick={(event) => onBankReview(current.id, event.currentTarget)}
            >
              {t(current.initialReview ? "reviewInitialBatch" : "pendingReviewCount", { count: current.pendingReview })}
            </button>
          ) : reviewUrl ? (
            <Link href={reviewUrl} className={`${linkClass} text-accent-soft-text`}>
              {t("pendingReviewCount", { count: current.pendingReview })}
            </Link>
          ) : (
            <button type="button" className={`${linkClass} text-accent-soft-text`} onClick={() => setMode("review")}>
              {t("pendingReviewCount", { count: current.pendingReview })}
            </button>
          ))}
      </div>
      {!mode && visibleError && (
        <p role={error ? "alert" : undefined} className="mt-2 text-xs text-neg">
          {visibleError}
        </p>
      )}
      {mode === "review" && <PluggyCardReview id={current.id} onClose={() => setMode(null)} />}
      {mode === "history" && (
        <PluggyHistoricalPreview
          linkId={current.id}
          sourceName={current.name}
          blocker={current.importMode === "consult" ? "consult" : current.initialReview ? "initial" : undefined}
          onClose={() => setMode(null)}
          onStaged={({ review }) => finishHistory(review)}
        />
      )}
      {(mode === "settings" || mode === "disconnect") && (
        <Modal title={t(mode === "settings" ? "manage" : "unlink")} onClose={() => setMode(null)} busy={busy}>
          {mode === "disconnect" ? (
            <p className="text-sm text-muted">{t("unlinkHelp")}</p>
          ) : (
            <div className="grid min-w-0 gap-4">
              <fieldset className="grid min-w-0 gap-2" disabled={busy}>
                <legend className="mb-2 text-sm font-semibold">{t("syncControls.modeLabel")}</legend>
                {pluggyImportModes.map((option) => (
                  <label
                    key={option}
                    className="flex min-w-0 cursor-pointer items-start gap-3 rounded-field bg-surface-2 p-3 ring-1 ring-border has-checked:bg-accent-soft has-checked:ring-accent/50 has-disabled:cursor-wait"
                  >
                    <input
                      type="radio"
                      name={`${controlId}-mode`}
                      className="mt-0.5 size-4 shrink-0 accent-accent"
                      checked={(operation?.type === "importMode" ? operation.next : current.importMode) === option}
                      onChange={() => void run({ type: "importMode", next: option })}
                      aria-describedby={`${controlId}-${option}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{t(`syncControls.mode.${option}`)}</span>
                      <span id={`${controlId}-${option}`} className="mt-0.5 block text-xs text-muted">
                        {t(`syncControls.modeHelp.${option}`)}
                      </span>
                    </span>
                    <span className="shrink-0 text-muted" aria-hidden="true">
                      <Icon name={modeIcons[option]} size={16} />
                    </span>
                  </label>
                ))}
              </fieldset>
              <label className="flex cursor-pointer items-start gap-3 rounded-field border border-border p-3">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-accent"
                  checked={(operation?.type === "toggle" ? operation.next : undefined) ?? current.autoSync}
                  disabled={busy}
                  onChange={() => void run({ type: "toggle", next: !current.autoSync })}
                  aria-describedby={`${controlId}-fetch`}
                />
                <span>
                  <span className="block text-sm font-semibold">{t("syncControls.scheduledLabel")}</span>
                  <span className="mt-0.5 block text-xs text-muted" id={`${controlId}-fetch`}>
                    {t("syncControls.scheduledHelp")}
                  </span>
                </span>
              </label>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-neg">
              {error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            {mode === "disconnect" && (
              <button type="button" className={btn} disabled={busy} onClick={() => setMode("settings")}>
                {tc("cancel")}
              </button>
            )}
            <button
              type="button"
              className={mode === "settings" ? `${btn} text-neg` : btnAccent}
              disabled={busy}
              onClick={() => (mode === "settings" ? setMode("disconnect") : void run({ type: "disconnect" }))}
            >
              {t("unlink")}
            </button>
            {mode === "settings" && (
              <button type="button" className={btnAccent} disabled={busy} onClick={() => setMode(null)}>
                {t("closeSettings")}
              </button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
