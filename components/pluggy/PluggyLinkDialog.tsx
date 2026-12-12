"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import type { ImportAccount } from "@/components/extrato/import/ImportReview";
import { BankBadge } from "@/components/ui/BankBadge";
import { DatePicker } from "@/components/ui/DatePicker";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { useToast } from "@/components/ui/ToastProvider";
import { createPluggyLink, listPluggySources } from "@/lib/actions/pluggy-links";
import { stagePluggyLinkHistory, syncPluggyLink } from "@/lib/actions/pluggy-sync";
import { isoDay, parseDay } from "@/lib/dates";
import { suggestPluggyDestination, type PluggyDestination } from "@/lib/pluggy/account-suggestion";
import { PLUGGY_MAX_DAYS } from "@/lib/pluggy/config";
import { pluggyToday } from "@/lib/pluggy/statement";
import { btn, btnAccent, field, fieldLabel, inputWrap } from "@/lib/ui";

interface Props {
  kind: "BANK" | "CREDIT_CARD";
  destinations: PluggyDestination[];
  destinationId?: string;
  linkedSourceIds: string[];
  onClose: () => void;
  onHistoryReady?: (linkId: string, newAccount?: ImportAccount) => void;
}

const CREATE_ACCOUNT = "__create_account__";
const HISTORY_PERIODS = ["week", "month", "quarter", "halfYear", "custom"] as const;
const HISTORY_DAYS = { week: 7, month: 30, quarter: 90, halfYear: 180 };
type HistoryPeriod = (typeof HISTORY_PERIODS)[number];

function dateDaysAgo(days: number) {
  const date = parseDay(pluggyToday());
  date.setUTCDate(date.getUTCDate() - days);
  return isoDay(date);
}

export function PluggyLinkDialog({
  kind,
  destinations,
  destinationId,
  linkedSourceIds,
  onClose,
  onHistoryReady,
}: Props) {
  const t = useTranslations("pluggy.links");
  const c = useTranslations("common.actions");
  const format = useFormatter();
  const router = useRouter();
  const toast = useToast();
  const fromId = useId();
  const periodFieldId = useId();
  const targetFieldId = useId();
  const [request, setRequest] = useState(0);
  const [sources, setSources] = useState<
    Extract<Awaited<ReturnType<typeof listPluggySources>>, { ok: true }>["data"] | null
  >(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sourceId, setSourceId] = useState("");
  const [targetId, setTargetId] = useState(
    destinationId ?? (kind === "BANK" && !destinations.length ? CREATE_ACCOUNT : ""),
  );
  const [newName, setNewName] = useState("");
  const [newBank, setNewBank] = useState("");
  const [importHistory, setImportHistory] = useState(false);
  const [autoSync, setAutoSync] = useState(false);
  const [period, setPeriod] = useState<HistoryPeriod>("month");
  const [customFrom, setCustomFrom] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void listPluggySources()
      .then((result) => {
        if (!active) return;
        if (result.ok) setSources(result.data.filter((source) => source.kind === kind));
        else setLoadError(result.error);
      })
      .catch(() => {
        if (active) setLoadError(t("requestFailed"));
      });
    return () => {
      active = false;
    };
  }, [kind, request, t]);

  const target = destinations.find(({ id }) => id === targetId);
  const source = sources?.find(({ id }) => id === sourceId);
  const creating = targetId === CREATE_ACCOUNT;
  const stageHistory = kind === "BANK" && importHistory;
  const from = period === "custom" ? customFrom : dateDaysAgo(HISTORY_DAYS[period] - 1);
  const missingHistoryDate = importHistory && !from;
  const suggestion =
    kind === "BANK" && source && !destinationId ? suggestPluggyDestination(source, destinations) : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !source || (!target && !creating) || missingHistoryDate) return;
    setBusy(true);
    setError(null);
    let linked = false;
    let readyHistory: { id: string; account?: ImportAccount } | undefined;
    try {
      const result = await createPluggyLink({
        providerAccountId: source.id,
        bankAccountId: kind === "BANK" && !creating ? target?.id : undefined,
        creditCardId: kind === "CREDIT_CARD" ? target?.id : undefined,
        newBankAccount: creating ? { name: newName.trim(), bank: newBank.trim() } : undefined,
        autoSync,
        importFrom: importHistory ? from : undefined,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      linked = true;
      toast(t("linked"));
      if (importHistory) {
        const sync = await (stageHistory ? stagePluggyLinkHistory(result.data.id) : syncPluggyLink(result.data.id));
        if (sync.ok && stageHistory && sync.data.review > 0 && result.data.bankAccountId) {
          readyHistory = {
            id: result.data.id,
            account: creating
              ? { id: result.data.bankAccountId, name: newName.trim(), bank: newBank.trim(), balance: 0 }
              : undefined,
          };
        } else toast(sync.ok ? t("syncResult", { ...sync.data }) : sync.error);
      }
    } catch {
      if (linked) toast(t("requestFailed"));
      else setError(t("requestFailed"));
    } finally {
      setBusy(false);
      if (linked) {
        onClose();
        if (readyHistory) onHistoryReady?.(readyHistory.id, readyHistory.account);
        router.refresh();
      }
    }
  }

  return (
    <Modal
      title={t(kind === "BANK" ? "connectBank" : "connectCard")}
      description={t("pickerHelp")}
      onClose={onClose}
      busy={busy}
    >
      <form className="grid min-w-0 grid-cols-1 gap-5" onSubmit={submit}>
        <fieldset className="grid w-full min-w-0 grid-cols-1 gap-2" disabled={busy}>
          <legend className="mb-2 text-sm font-semibold text-text">{t("source")}</legend>
          {loadError ? (
            <div className="grid justify-items-start gap-2">
              <p role="alert" className="text-sm wrap-anywhere text-neg">
                {loadError}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={btn}
                  onClick={() => {
                    setLoadError(null);
                    setRequest(request + 1);
                  }}
                >
                  {t("retry")}
                </button>
                <Link href="/conta#meu-pluggy" className={btn}>
                  {t("setup")}
                </Link>
              </div>
            </div>
          ) : !sources ? (
            <p role="status" className="rounded-field bg-surface-2 p-3.5 text-sm text-muted">
              {t("loading")}
            </p>
          ) : !sources.length ? (
            <div className="grid justify-items-start gap-2">
              <p className="text-sm text-muted">{t(kind === "BANK" ? "noBanks" : "noCards")}</p>
              <Link href="/conta#meu-pluggy" className={btn}>
                {t("setup")}
              </Link>
            </div>
          ) : (
            sources.map((option) => {
              const alreadyLinked = linkedSourceIds.includes(option.id);
              return (
                <label
                  key={option.id}
                  className="flex min-w-0 cursor-pointer items-start gap-2.5 rounded-field border border-border p-3 has-checked:border-accent has-checked:bg-accent-soft has-disabled:cursor-default has-disabled:bg-surface-2"
                >
                  <BankBadge bank={option.name} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold wrap-anywhere">{option.name}</span>
                    {option.last4 && <span className="text-xs text-muted">•••• {option.last4}</span>}
                    {kind === "BANK" && Number.isFinite(option.balance) && (
                      <span className="mt-1 flex flex-wrap items-baseline gap-x-1.5 text-xs text-muted">
                        {t("bankBalance")} <Money value={option.balance} size={13} />
                      </span>
                    )}
                    {alreadyLinked && <span className="block text-xs text-muted">{t("alreadyLinked")}</span>}
                  </span>
                  <input
                    type="radio"
                    className="mt-1 size-4 shrink-0 accent-accent"
                    name="provider"
                    value={option.id}
                    disabled={alreadyLinked}
                    checked={sourceId === option.id}
                    onChange={() => {
                      setSourceId(option.id);
                      setNewName(option.name.slice(0, 40).trimEnd());
                      setNewBank(option.name.slice(0, 40).trimEnd());
                      setError(null);
                    }}
                  />
                </label>
              );
            })
          )}
        </fieldset>

        {source && (
          <fieldset className="grid w-full min-w-0 grid-cols-1 gap-3" disabled={busy}>
            {destinationId && target ? (
              <div className="min-w-0 rounded-field bg-surface-2 px-3.5 py-3 text-sm wrap-anywhere">
                <span className="text-muted">{t("destination")}</span>
                <span className="mt-1 block font-semibold">{target.name}</span>
              </div>
            ) : (
              <div className={`${field} min-w-0`}>
                <label htmlFor={targetFieldId} className={fieldLabel}>
                  {t("destination")}
                </label>
                <select
                  id={targetFieldId}
                  className={`${inputWrap} w-full max-w-full min-w-0 truncate text-sm text-text`}
                  value={targetId}
                  onChange={(event) => setTargetId(event.target.value)}
                  required
                >
                  <option value="" disabled>
                    {t("pickDestination")}
                  </option>
                  {destinations.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.detail && ` · ${item.detail}`}
                    </option>
                  ))}
                  {kind === "BANK" && <option value={CREATE_ACCOUNT}>{t("createBank")}</option>}
                </select>
              </div>
            )}
            {suggestion && !targetId && (
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-field bg-accent-soft p-3">
                <div className="min-w-0">
                  <span className="block text-xs font-medium text-accent-soft-text">{t("suggestedAccount")}</span>
                  <span className="block text-sm font-semibold wrap-anywhere">{suggestion.destination.name}</span>
                  <span className="block text-xs text-muted">
                    {t(
                      suggestion.closeBalance
                        ? suggestion.nameMatch
                          ? "matchNameBalance"
                          : "matchBalance"
                        : "matchName",
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  className={`${btn} max-w-full !px-3`}
                  onClick={() => setTargetId(suggestion.destination.id)}
                >
                  {t("useSuggestion")}
                </button>
              </div>
            )}
            {kind === "BANK" && target?.balance !== undefined && (
              <p className="flex flex-wrap items-baseline gap-x-1.5 text-xs text-muted">
                {t("tulvoBalance")} <Money value={target.balance} size={13} />
              </p>
            )}
            {creating && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={`${field} min-w-0`}>
                  <span className={fieldLabel}>{t("accountName")}</span>
                  <input
                    className={`${inputWrap} w-full min-w-0`}
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                    maxLength={40}
                    required
                  />
                </label>
                <label className={`${field} min-w-0`}>
                  <span className={fieldLabel}>{t("bankName")}</span>
                  <input
                    className={`${inputWrap} w-full min-w-0`}
                    value={newBank}
                    onChange={(event) => setNewBank(event.target.value)}
                    maxLength={40}
                    required
                  />
                </label>
                <p className="text-xs leading-relaxed text-muted sm:col-span-2">{t("newBankBalance")}</p>
              </div>
            )}
            <div className="grid gap-3 rounded-field bg-surface-2 p-3.5 text-sm">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-accent"
                  checked={importHistory}
                  onChange={(event) => setImportHistory(event.target.checked)}
                />
                <span>
                  <span className="block font-semibold">{t("importHistory")}</span>
                  <span className="text-xs text-muted">{t("importHistoryHelp")}</span>
                </span>
              </label>
              {importHistory && (
                <div className="ml-6 grid min-w-0 grid-cols-1 gap-3 rounded-field bg-surface p-3">
                  <FieldSelect
                    id={periodFieldId}
                    label={t("historyPeriod.label")}
                    value={period}
                    options={HISTORY_PERIODS.map((option) => ({ value: option, label: t(`historyPeriod.${option}`) }))}
                    onChange={(value) => {
                      const selected = HISTORY_PERIODS.find((option) => option === value);
                      if (selected) setPeriod(selected);
                    }}
                  />
                  {period === "custom" && (
                    <div className={field}>
                      <label htmlFor={fromId} className={fieldLabel}>
                        {t("from")}
                      </label>
                      <DatePicker
                        id={fromId}
                        value={customFrom}
                        min={dateDaysAgo(PLUGGY_MAX_DAYS)}
                        max={pluggyToday()}
                        onChange={setCustomFrom}
                        disabled={busy}
                        required
                      />
                    </div>
                  )}
                  {from && (
                    <p className="text-xs text-muted">
                      {t("historyPeriod.range", {
                        date: format.dateTime(parseDay(from), { dateStyle: "medium", timeZone: "UTC" }),
                      })}
                    </p>
                  )}
                </div>
              )}
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-accent"
                  checked={autoSync}
                  onChange={(event) => setAutoSync(event.target.checked)}
                />
                <span>
                  <span className="block font-semibold">{t("automatic")}</span>
                  <span className="text-xs text-muted">{t("automaticHelp")}</span>
                </span>
              </label>
            </div>
          </fieldset>
        )}

        {error && (
          <p role="alert" className="rounded-field bg-neg-soft p-3 text-sm wrap-anywhere text-neg">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          <button type="button" className={btn} onClick={onClose} disabled={busy}>
            {c("cancel")}
          </button>
          <button
            type="submit"
            className={btnAccent}
            disabled={busy || !source || (!target && !creating) || missingHistoryDate}
          >
            <Icon name="plug" size={15} />
            {busy
              ? t(stageHistory ? "preparingReview" : "connecting")
              : t(stageHistory ? "linkAndReview" : importHistory ? "linkAndImport" : "linkOnly")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
