"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { MerchantSelect } from "@/components/merchants/MerchantSelect";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { DatePicker } from "@/components/ui/DatePicker";
import { Modal } from "@/components/ui/Modal";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { Segmented } from "@/components/ui/Segmented";
import { useToast } from "@/components/ui/ToastProvider";
import {
  createRecurring,
  deleteRecurring,
  endRecurring,
  resumeRecurring,
  updateRecurring,
  type RecurringInput,
} from "@/lib/actions/recurring";
import type { BillKind, BillMode, RecurringEntryDTO } from "@/lib/bills";
import { todayIso } from "@/lib/dates";
import type { MerchantDTO } from "@/lib/merchants/types";
import type { IntervalUnit } from "@/lib/subscription-schedule";
import { btn, btnAccent, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 w-full flex-1 bg-transparent text-sm font-medium text-text outline-none placeholder:text-faint";

export interface BillAccount {
  id: string;
  name: string;
  bank: string;
}

export interface BillCategory {
  id: string;
  name: string;
  hue: number;
  kind: "RECEITA" | "DESPESA";
}

interface RecurringModalProps {
  entry: RecurringEntryDTO | null;
  accounts: BillAccount[];
  categories: BillCategory[];
  onClose: () => void;
}

type EndKind = RecurringInput["end"];
type Confirming = "end" | "delete" | null;

function weekdayOf(iso: string) {
  return new Date(`${iso}T00:00:00.000Z`).getUTCDay();
}

export function RecurringModal({ entry, accounts, categories, onClose }: RecurringModalProps) {
  const router = useRouter();
  const toast = useToast();
  const locale = useLocale();
  const t = useTranslations("bills.form");
  const tc = useTranslations("common");
  const today = todayIso();
  const e = entry;

  const [kind, setKind] = useState<BillKind>(e?.kind ?? "SAIDA");
  const [description, setDescription] = useState(e?.description ?? "");
  const [merchant, setMerchant] = useState<MerchantDTO | null>(e?.merchant ?? null);
  const [amount, setAmount] = useState(e ? e.amount.toFixed(2) : "");
  const [accountId, setAccountId] = useState(
    e && accounts.some(({ id }) => id === e.accountId) ? e.accountId : (accounts[0]?.id ?? ""),
  );
  const [toAccountId, setToAccountId] = useState(
    e?.toAccountId && accounts.some(({ id }) => id === e.toAccountId) ? e.toAccountId : "",
  );
  const [categoryId, setCategoryId] = useState(e?.categoryId ?? "");
  const [frequency, setFrequency] = useState<IntervalUnit>(e?.frequency ?? "MONTH");
  const [startDate, setStartDate] = useState(e?.startDate ?? today);
  const [monthDay, setMonthDay] = useState(
    String(e && e.frequency === "MONTH" ? e.anchorDay : Number((e?.startDate ?? today).slice(8, 10))),
  );
  const [weekday, setWeekday] = useState(
    String(e && e.frequency === "WEEK" ? e.anchorDay : weekdayOf(e?.startDate ?? today)),
  );
  const [end, setEnd] = useState<EndKind>(e?.endDate ? "date" : e?.maxOccurrences ? "count" : "never");
  const [endDate, setEndDate] = useState(e?.endDate ?? "");
  const [count, setCount] = useState(String(e?.maxOccurrences ?? 12));
  const [mode, setMode] = useState<BillMode>(e?.mode ?? "CONFIRM");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState<Confirming>(null);

  const kindOptions = [
    { value: "SAIDA", label: t("kinds.SAIDA") },
    { value: "ENTRADA", label: t("kinds.ENTRADA") },
    ...(accounts.length > 1 ? [{ value: "MOVIMENTACAO", label: t("kinds.MOVIMENTACAO") } as const] : []),
  ] as const;
  const frequencyOptions = [
    { value: "MONTH", label: t("frequencies.MONTH") },
    { value: "WEEK", label: t("frequencies.WEEK") },
    { value: "YEAR", label: t("frequencies.YEAR") },
  ] as const;
  const endOptions = [
    { value: "never", label: t("endOptions.never") },
    { value: "date", label: t("endOptions.date") },
    { value: "count", label: t("endOptions.count") },
  ] as const;
  const weekdayOptions = Array.from({ length: 7 }, (_, index) => {
    const name = new Date(Date.UTC(2026, 0, 4 + index)).toLocaleDateString(locale, {
      weekday: "long",
      timeZone: "UTC",
    });
    return { value: String(index), label: name.charAt(0).toUpperCase() + name.slice(1) };
  });
  const transfer = kind === "MOVIMENTACAO";
  const wantedKind = kind === "ENTRADA" ? "RECEITA" : "DESPESA";
  const accountOptions = accounts.map((account) => ({
    value: account.id,
    label: account.name,
    sublabel: account.bank,
  }));
  const categoryOptions = categories
    .filter((category) => category.kind === wantedKind)
    .map((category) => ({ value: category.id, label: category.name, hue: category.hue }));

  const changeKind = (next: BillKind) => {
    setKind(next);
    const nextKind = next === "ENTRADA" ? "RECEITA" : "DESPESA";
    if (next === "MOVIMENTACAO" || categories.find(({ id }) => id === categoryId)?.kind !== nextKind) setCategoryId("");
    if (next === "MOVIMENTACAO" && (!toAccountId || toAccountId === accountId)) {
      setToAccountId(accounts.find(({ id }) => id !== accountId)?.id ?? "");
    }
  };

  const run = async (action: () => Promise<void>, message: string) => {
    setError(null);
    setPending(true);
    try {
      await action();
      toast(message);
      router.refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("saveFailed"));
      setPending(false);
      throw cause;
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const data: RecurringInput = {
      description,
      amount: Number(amount.replace(",", ".")) || 0,
      kind,
      accountId,
      toAccountId: transfer ? toAccountId : null,
      categoryId: transfer ? "" : categoryId,
      merchantId: transfer ? null : (merchant?.id ?? null),
      frequency,
      anchorDay: frequency === "WEEK" ? Number(weekday) : Math.round(Number(monthDay) || 0),
      startDate,
      end,
      endDate,
      maxOccurrences: Math.round(Number(count) || 0),
      mode,
    };
    await run(() => (e ? updateRecurring(e.id, data) : createRecurring(data)), e ? t("updated") : t("added")).catch(
      () => undefined,
    );
  };

  if (confirming && e) {
    const removing = confirming === "delete";
    return (
      <ConfirmDialog
        title={removing ? t("deleteTitle") : t("endTitle")}
        description={
          removing ? t("deleteDescription", { name: e.description }) : t("endDescription", { name: e.description })
        }
        confirmLabel={removing ? tc("actions.delete") : t("endConfirm")}
        onClose={() => setConfirming(null)}
        onConfirm={() =>
          run(() => (removing ? deleteRecurring(e.id) : endRecurring(e.id)), removing ? t("deleted") : t("endedToast"))
        }
      />
    );
  }

  return (
    <Modal
      title={e ? t("titleEdit") : t("titleNew")}
      description={t("description")}
      onClose={onClose}
      busy={pending}
      wide
    >
      {accounts.length === 0 && !e ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm leading-relaxed text-muted">{t("noAccounts")}</p>
          <Link className={btnAccent} href="/contas" onClick={onClose}>
            {t("goToAccounts")}
          </Link>
        </div>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={handleSubmit} aria-busy={pending}>
          <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4 disabled:opacity-70">
            <div className="flex">
              <Segmented value={kind} options={kindOptions} onChange={changeKind} size="md" />
            </div>

            <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
              <div className={field}>
                <label className={fieldLabel} htmlFor="bill-description">
                  {t("name")}
                </label>
                <div className={inputWrap}>
                  <input
                    id="bill-description"
                    className={input}
                    placeholder={t("namePlaceholder")}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    maxLength={80}
                    required
                  />
                </div>
              </div>
              <CurrencyInput
                id="bill-amount"
                label={t("amount")}
                value={amount}
                onValueChange={setAmount}
                min={0.01}
                required
              />
            </div>
            {!transfer && <MerchantSelect value={merchant} onChange={setMerchant} description={description} />}

            <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
              <SearchableSelect
                id="bill-account"
                label={transfer ? t("fromAccount") : t("account")}
                value={accountId}
                options={accountOptions}
                onChange={(next) => {
                  setAccountId(next);
                  if (next === toAccountId) setToAccountId("");
                }}
                required
              />
              {transfer ? (
                <SearchableSelect
                  id="bill-to-account"
                  label={t("toAccount")}
                  value={toAccountId}
                  options={accountOptions.filter(({ value }) => value !== accountId)}
                  onChange={setToAccountId}
                  required
                />
              ) : (
                <SearchableSelect
                  id="bill-category"
                  label={t("category")}
                  value={categoryId}
                  options={categoryOptions}
                  onChange={setCategoryId}
                  emptyLabel={t("uncategorized")}
                />
              )}
            </div>
            {transfer && <p className="text-xs leading-snug text-faint">{t("transferHint")}</p>}

            <div className={field}>
              <span className={fieldLabel}>{t("frequency")}</span>
              <div className="flex">
                <Segmented value={frequency} options={frequencyOptions} onChange={setFrequency} />
              </div>
            </div>

            <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
              {frequency === "MONTH" && (
                <div className={field}>
                  <label className={fieldLabel} htmlFor="bill-day">
                    {t("dayOfMonth")}
                  </label>
                  <div className={inputWrap}>
                    <input
                      id="bill-day"
                      className={input}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={31}
                      value={monthDay}
                      onChange={(event) => setMonthDay(event.target.value)}
                      required
                    />
                  </div>
                  <span className="text-xs leading-snug text-faint">{t("dayHint")}</span>
                </div>
              )}
              {frequency === "WEEK" && (
                <SearchableSelect
                  id="bill-weekday"
                  label={t("weekday")}
                  value={weekday}
                  options={weekdayOptions}
                  onChange={setWeekday}
                  required
                />
              )}
              <div className={field}>
                <label className={fieldLabel} htmlFor="bill-start">
                  {frequency === "YEAR" ? t("yearDate") : t("startDate")}
                </label>
                <DatePicker id="bill-start" value={startDate} onChange={setStartDate} required />
                {frequency === "YEAR" && <span className="text-xs leading-snug text-faint">{t("yearHint")}</span>}
              </div>
            </div>

            <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
              <div className={field}>
                <span className={fieldLabel}>{t("ends")}</span>
                <div className="flex">
                  <Segmented value={end} options={endOptions} onChange={setEnd} />
                </div>
              </div>
              {end === "date" && (
                <div className={field}>
                  <label className={fieldLabel} htmlFor="bill-end">
                    {t("endDate")}
                  </label>
                  <DatePicker id="bill-end" value={endDate} onChange={setEndDate} required />
                </div>
              )}
              {end === "count" && (
                <div className={field}>
                  <label className={fieldLabel} htmlFor="bill-count">
                    {t("count")}
                  </label>
                  <div className={inputWrap}>
                    <input
                      id="bill-count"
                      className={input}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={600}
                      value={count}
                      onChange={(event) => setCount(event.target.value)}
                      required
                    />
                  </div>
                </div>
              )}
            </div>

            <div className={field}>
              <span className={fieldLabel}>{t("mode")}</span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label={t("mode")}>
                {(["CONFIRM", "AUTO"] as const).map((option) => {
                  const checked = mode === option;
                  return (
                    <label
                      key={option}
                      className={`flex cursor-pointer items-start gap-3 rounded-field border px-3.5 py-3 transition-colors ${checked ? "border-accent bg-accent-soft" : "border-border bg-surface hover:bg-surface-hover"}`}
                    >
                      <input
                        type="radio"
                        name="bill-mode"
                        checked={checked}
                        onChange={() => setMode(option)}
                        className="mt-0.5 size-4 shrink-0 accent-accent"
                      />
                      <span className="min-w-0 text-sm">
                        <span className="block font-semibold text-text">{t(`modes.${option}`)}</span>
                        <span className="mt-0.5 block text-xs leading-snug text-muted">{t(`modeHints.${option}`)}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </fieldset>

          {error && (
            <div className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] font-semibold text-neg" role="alert">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.25 border-t border-border pt-4">
            {e && (
              <button
                type="button"
                className={`${btn} text-neg`}
                onClick={() => setConfirming("delete")}
                disabled={pending}
              >
                {tc("actions.delete")}
              </button>
            )}
            {e && !e.ended && (
              <button type="button" className={btn} onClick={() => setConfirming("end")} disabled={pending}>
                {t("end")}
              </button>
            )}
            {e?.stopped && (
              <button
                type="button"
                className={btn}
                disabled={pending}
                onClick={() => run(() => resumeRecurring(e.id), t("resumed")).catch(() => undefined)}
              >
                {t("resume")}
              </button>
            )}
            <div className="flex-1" />
            <button type="button" className={btn} onClick={onClose} disabled={pending}>
              {tc("actions.cancel")}
            </button>
            <button type="submit" className={`${btnAccent} disabled:opacity-65`} disabled={pending}>
              {pending && (
                <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
              )}
              {e ? tc("actions.saveChanges") : t("submitNew")}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
