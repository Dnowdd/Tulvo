"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { PluggyCardReview } from "@/components/pluggy/PluggyCardReview";
import { listPluggyLinks, removePluggyLink, updatePluggyLink } from "@/lib/actions/pluggy-links";
import { syncPluggyLink } from "@/lib/actions/pluggy-sync";
import { btn, btnAccent, link as linkClass } from "@/lib/ui";

export type LinkedSource = Extract<Awaited<ReturnType<typeof listPluggyLinks>>, { ok: true }>["data"][number];
type Operation = "sync" | "toggle" | "toggleCardImport" | "disconnect";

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
  const [mode, setMode] = useState<"settings" | "disconnect" | "review" | null>(null);
  const [operation, setOperation] = useState<{ type: Operation; next?: boolean } | null>(null);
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
    const next =
      action === "toggle" ? !current.autoSync : action === "toggleCardImport" ? !current.autoImportCard : undefined;
    setOperation({ type: action, next });
    setError(null);
    try {
      if (action === "sync") {
        const result = await syncPluggyLink(current.id);
        if (!result.ok) setError(result.error);
        else if (current.bankAccountId && current.initialReview && result.data.review > 0 && trigger && onBankReview) {
          onBankReview(current.id, trigger);
        } else toast(t("syncResult", { ...result.data }));
      } else {
        const result = await (action === "disconnect"
          ? removePluggyLink(current.id)
          : updatePluggyLink(
              action === "toggleCardImport"
                ? { id: current.id, autoImportCard: Boolean(next) }
                : { id: current.id, autoSync: Boolean(next) },
            ));
        if (!result.ok) setError(result.error);
        else {
          toast(t(action === "disconnect" ? "unlinked" : "saved"));
          if (action === "disconnect") setMode(null);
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
    ? {
        pathname: "/extrato",
        query: { conta: current.bankAccountId, importar: "1", pluggyReview: current.id },
      }
    : null;

  function openSettings() {
    setError(null);
    setMode("settings");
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
          </div>
        </div>
        <button type="button" className={linkClass} onClick={openSettings}>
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
      {lastResult && (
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
      {current.autoSync && current.initialReview && (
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
            onClick={(event) => void run("sync", event.currentTarget)}
          >
            <Icon name="refresh" size={14} />
            {operation?.type === "sync" ? t("syncing") : t("sync")}
          </button>
        ) : (
          <Link href="/conta#meu-pluggy" className={linkClass}>
            {t("reconnect")}
          </Link>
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
      {(mode === "settings" || mode === "disconnect") && (
        <Modal title={t(mode === "settings" ? "manage" : "unlink")} onClose={() => setMode(null)} busy={busy}>
          {mode === "disconnect" ? (
            <p className="text-sm text-muted">{t("unlinkHelp")}</p>
          ) : (
            <div className="divide-y divide-border rounded-field border border-border bg-surface-2">
              <label className="flex cursor-pointer items-start gap-3 p-3">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-accent"
                  checked={(operation?.type === "toggle" ? operation.next : undefined) ?? current.autoSync}
                  disabled={busy}
                  onChange={() => void run("toggle")}
                  aria-describedby={`${controlId}-fetch`}
                />
                <span>
                  <span className="block text-sm font-semibold">{t("automatic")}</span>
                  <span className="mt-0.5 block text-xs text-muted" id={`${controlId}-fetch`}>
                    {t("automaticHelp")}
                  </span>
                </span>
              </label>
              {current.creditCardId && (
                <label className="flex cursor-pointer items-start gap-3 p-3">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 accent-accent"
                    checked={
                      (operation?.type === "toggleCardImport" ? operation.next : undefined) ?? current.autoImportCard
                    }
                    disabled={busy}
                    onChange={() => void run("toggleCardImport")}
                    aria-describedby={`${controlId}-import`}
                  />
                  <span>
                    <span className="block text-sm font-semibold">{t("automaticCardImport")}</span>
                    <span className="mt-0.5 block text-xs text-muted" id={`${controlId}-import`}>
                      {t("automaticCardImportHelp")}
                    </span>
                  </span>
                </label>
              )}
            </div>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-neg">
              {error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" className={btn} disabled={busy} onClick={() => setMode(null)}>
              {mode === "settings" ? t("closeSettings") : tc("cancel")}
            </button>
            <button
              type="button"
              className={btnAccent}
              disabled={busy}
              onClick={() => (mode === "settings" ? setMode("disconnect") : void run("disconnect"))}
            >
              {t("unlink")}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
