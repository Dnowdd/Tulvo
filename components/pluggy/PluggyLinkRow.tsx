"use client";

import { useState } from "react";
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
  const [mode, setMode] = useState<"settings" | "disconnect" | "review" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
  async function run(action: "sync" | "toggle" | "disconnect", trigger?: HTMLButtonElement) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (action === "sync") {
        const result = await syncPluggyLink(current.id);
        if (!result.ok) setError(result.error);
        else if (current.bankAccountId && current.initialReview && result.data.review > 0 && trigger && onBankReview) {
          onBankReview(current.id, trigger);
        } else toast(t("syncResult", { ...result.data }));
      } else {
        const result = await (action === "toggle"
          ? updatePluggyLink({ id: current.id, autoSync: !current.autoSync })
          : removePluggyLink(current.id));
        if (!result.ok) setError(result.error);
        else {
          toast(t(action === "disconnect" ? "unlinked" : "saved"));
          setMode(null);
        }
      }
      router.refresh();
    } catch {
      setError(t("requestFailed"));
    } finally {
      setBusy(false);
    }
  }

  const formatStamp = (stamp: string) => format.dateTime(new Date(stamp), { dateStyle: "medium", timeStyle: "short" });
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
            <p className="text-xs text-muted">
              {current.lastSyncedAt ? t("lastSync", { time: formatStamp(current.lastSyncedAt) }) : t("neverSynced")}
            </p>
            {current.providerUpdatedAt && (
              <p className="text-xs text-muted">{t("bankUpdated", { time: formatStamp(current.providerUpdatedAt) })}</p>
            )}
            {current.autoSync && current.initialReview && (
              <p className="text-xs text-muted">{t("automaticAfterReview")}</p>
            )}
          </div>
        </div>
        <button type="button" className={linkClass} onClick={openSettings}>
          {t("manage")}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        {configured ? (
          <button
            type="button"
            className={linkClass}
            disabled={busy}
            onClick={(event) => void run("sync", event.currentTarget)}
          >
            <Icon name="refresh" size={14} />
            {busy ? t("syncing") : t("sync")}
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
      {!mode && (error || current.lastError) && (
        <p role={error ? "alert" : undefined} className="mt-2 text-xs text-neg">
          {error ?? current.lastError}
        </p>
      )}
      {mode === "review" && <PluggyCardReview id={current.id} onClose={() => setMode(null)} />}
      {(mode === "settings" || mode === "disconnect") && (
        <Modal title={t(mode === "settings" ? "manage" : "unlink")} onClose={() => setMode(null)} busy={busy}>
          <p className="mb-3 text-sm text-muted">{mode === "settings" ? t("automaticHelp") : t("unlinkHelp")}</p>
          {mode === "settings" && (
            <label className="flex cursor-pointer items-center gap-2 rounded-field bg-surface-2 p-3 text-sm font-semibold">
              <input
                type="checkbox"
                className="size-4 accent-accent"
                checked={current.autoSync}
                disabled={busy}
                onChange={() => void run("toggle")}
              />
              {t("automatic")}
            </label>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-neg">
              {error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" className={btn} disabled={busy} onClick={() => setMode(null)}>
              {tc("cancel")}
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
