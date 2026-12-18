"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { useToast } from "@/components/ui/ToastProvider";
import { loadPluggyCardReview, savePluggyCardReview } from "@/lib/actions/pluggy-sync";
import { fmt } from "@/lib/format";
import type { PluggyCardDecision } from "@/lib/pluggy/sync-review";
import { btn, btnAccent, inputWrap } from "@/lib/ui";

type Rows = Extract<Awaited<ReturnType<typeof loadPluggyCardReview>>, { ok: true }>["data"]["rows"];

export function PluggyCardReview({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations("pluggy.links");
  const tc = useTranslations("common.actions");
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();
  const [rows, setRows] = useState<Rows | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void loadPluggyCardReview(id)
      .then((result) => {
        if (!active) return;
        if (result.ok) setRows(result.data.rows);
        else setError(result.error);
      })
      .catch(() => {
        if (active) setError(t("requestFailed"));
      });
    return () => {
      active = false;
    };
  }, [attempt, id, t]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !rows) return;
    const decisions = rows.flatMap<PluggyCardDecision>(({ externalId, version }) => {
      const choice = choices[externalId];
      if (!choice) return [];
      if (choice === "import" || choice === "importUnmatched" || choice === "skip")
        return [{ externalId, version, action: choice }];
      return [{ externalId, version, action: "match", expenseId: choice }];
    });
    if (!decisions.length) return;

    setBusy(true);
    setError(null);
    try {
      const result = await savePluggyCardReview(id, decisions);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast(t("syncResult", { ...result.data }));
      router.refresh();
      onClose();
    } catch {
      setError(t("requestFailed"));
    } finally {
      setBusy(false);
    }
  }

  const dateLabel = (date: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(date));
  const ready = rows?.filter(({ externalId, canImportInBatch }) => canImportInBatch && !choices[externalId]) ?? [];
  const inBatch = rows?.filter(({ externalId }) => choices[externalId] === "importUnmatched") ?? [];

  function selectUnmatched() {
    setChoices((current) => ({
      ...current,
      ...Object.fromEntries(
        ready.filter(({ externalId }) => !current[externalId]).map(({ externalId }) => [externalId, "importUnmatched"]),
      ),
    }));
  }

  return (
    <Modal title={t("reviewCard")} description={t("reviewCardHelp")} onClose={onClose} busy={busy} wide>
      <form onSubmit={save} className="grid gap-3">
        {error && (
          <p role="alert" className="rounded-field bg-neg-soft p-3 text-sm text-neg">
            {error}
          </p>
        )}
        {!rows && !error && (
          <p role="status" className="text-sm text-muted">
            {t("loadingReview")}
          </p>
        )}
        {!rows && error && (
          <button
            type="button"
            className={`${btn} w-fit`}
            onClick={() => {
              setError(null);
              setAttempt(attempt + 1);
            }}
          >
            {t("retry")}
          </button>
        )}
        {rows?.length === 0 && <p className="text-sm text-muted">{t("nothingToReview")}</p>}
        {(ready.length > 0 || inBatch.length > 0) && (
          <div className="grid min-w-0 justify-items-start gap-2 rounded-field bg-surface-2 p-3">
            <p className="text-sm text-muted">{t("cardBatchHelp")}</p>
            {ready.length > 0 && (
              <button type="button" className={btn} onClick={selectUnmatched} disabled={busy}>
                {t("selectCardBatch", { count: ready.length })}
              </button>
            )}
            {inBatch.length > 0 && (
              <p role="status" className="text-sm text-muted">
                {t("cardBatchSelection", {
                  count: inBatch.length,
                  amount: fmt(inBatch.reduce((sum, row) => sum + row.amount, 0)),
                })}
              </p>
            )}
          </div>
        )}
        {rows?.map((row) => {
          const savedChoice = choices[row.externalId];
          const choice = savedChoice === "importUnmatched" ? "import" : (savedChoice ?? "");
          const candidate = row.issue
            ? undefined
            : (row.candidates.find(({ id }) => id === choice) ?? row.candidates[0]);
          const defaults = !choice || choice === "import" ? row.importDefaults : undefined;
          return (
            <label className="grid gap-2 rounded-field border border-border p-3" key={row.externalId}>
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-sm font-semibold break-words">{row.description}</span>
                <Money value={row.amount} weight={650} />
              </span>
              <span className="text-xs text-muted">{dateLabel(row.date)}</span>
              <span className={`text-xs leading-relaxed ${row.issue ? "font-semibold text-warn" : "text-muted"}`}>
                {row.issue ? t(`cardNotice.${row.issue}`) : t(candidate ? "reviewMatchReason" : "reviewPurchaseReason")}
              </span>
              {candidate && (
                <span className="text-sm wrap-anywhere text-text">
                  {t(choice === candidate.id ? "reviewMatchedEntry" : "reviewPossibleEntry", {
                    description: candidate.description,
                    date: dateLabel(candidate.date),
                    amount: fmt(row.amount),
                  })}
                </span>
              )}
              {defaults &&
                (defaults.description || defaults.merchant || defaults.category || defaults.tags?.length) && (
                  <span className="grid gap-1 rounded-field bg-surface-2 p-2.5 text-xs wrap-anywhere text-muted">
                    <span className="font-semibold text-text">{t("reviewImportRule")}</span>
                    {defaults.description && (
                      <span>{t("reviewImportDescription", { description: defaults.description })}</span>
                    )}
                    {defaults.merchant && <span>{t("reviewImportMerchant", { merchant: defaults.merchant })}</span>}
                    {defaults.category && <span>{t("reviewImportCategory", { category: defaults.category })}</span>}
                    {defaults.tags?.length ? (
                      <span>{t("reviewImportTags", { tags: defaults.tags.join(", ") })}</span>
                    ) : null}
                  </span>
                )}
              <select
                className={`${inputWrap} w-full text-sm text-text`}
                value={choice}
                aria-label={t("reviewDecision", { description: row.description })}
                disabled={busy}
                onChange={(event) => setChoices({ ...choices, [row.externalId]: event.target.value })}
              >
                <option value="">{t("defer")}</option>
                {row.issue ? (
                  <option value="skip">{t("acknowledgeCardNotice")}</option>
                ) : (
                  <>
                    <option value="import">{t("addToInvoice")}</option>
                    {row.candidates.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {t("matchPurchase", { description: candidate.description, date: dateLabel(candidate.date) })}
                      </option>
                    ))}
                    <option value="skip">{t("ignorePurchase")}</option>
                  </>
                )}
              </select>
            </label>
          );
        })}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" className={btn} onClick={onClose} disabled={busy}>
            {tc("cancel")}
          </button>
          {Boolean(rows?.length) && (
            <button type="submit" className={btnAccent} disabled={busy || !Object.values(choices).some(Boolean)}>
              {busy ? t("saving") : t("saveReview")}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
