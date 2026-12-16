"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition, type FormEvent } from "react";
import { DatePicker } from "@/components/ui/DatePicker";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/ToastProvider";
import {
  loadPluggyInternational,
  refreshPluggyInternational,
  savePluggyInternationalRate,
} from "@/lib/actions/pluggy-international";
import { todayIso } from "@/lib/dates";
import { btn, btnAccent, card, fieldLabel, page, tag } from "@/lib/ui";

type Result = Awaited<ReturnType<typeof loadPluggyInternational>>;
type Data = Extract<Result, { ok: true }>["data"];
type Rate = Data["rates"][number];
type Account = Data["items"][number]["accounts"][number];
const INITIAL_TRANSACTIONS = 12;

function RateEditor({
  currency,
  saved,
  onClose,
  onSaved,
}: {
  currency: string;
  saved: Rate | undefined;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("pluggyInternational");
  const format = useFormatter();
  const today = todayIso();
  const [rate, setRate] = useState(
    saved ? format.number(saved.rate, { useGrouping: false, maximumFractionDigits: 8 }) : "",
  );
  const [quotedOn, setQuotedOn] = useState(saved?.quotedOn ?? today);
  const [error, setError] = useState<string | null>(null);
  const [busy, startUpdate] = useTransition();

  function update(remove: boolean) {
    if (busy) return;
    setError(null);
    const text = rate.trim();
    if (!remove && !/^\d{1,6}(?:[.,]\d{1,8})?$/.test(text)) {
      setError(t("errors.rate"));
      return;
    }
    startUpdate(async () => {
      try {
        const result = await savePluggyInternationalRate({
          currency,
          rate: remove ? null : Number(text.replace(",", ".")),
          quotedOn,
          expectedUpdatedAt: saved?.updatedAt ?? null,
        });
        if (result.ok) onSaved();
        else setError(result.error);
      } catch {
        setError(t("errors.save"));
      }
    });
  }

  return (
    <Modal title={t("quoteTitle", { currency })} description={t("quoteHelp")} onClose={onClose} busy={busy}>
      <form
        className="grid min-w-0 gap-4"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          update(false);
        }}
      >
        <label className={`${fieldLabel} grid gap-1.5`}>
          {t("rateLabel", { currency })}
          <input
            type="text"
            autoComplete="off"
            inputMode="decimal"
            required
            maxLength={15}
            className="w-full rounded-field bg-surface-2 px-3 py-2.5 text-sm text-text focus-visible:outline-2 focus-visible:outline-accent"
            value={rate}
            onChange={(event) => setRate(event.target.value)}
            disabled={busy}
          />
        </label>
        <div className="grid gap-1.5">
          <label htmlFor="foreign-quote-date" className={fieldLabel}>
            {t("quoteDate")}
          </label>
          <DatePicker id="foreign-quote-date" value={quotedOn} onChange={setQuotedOn} max={today} disabled={busy} />
        </div>
        {error && (
          <p className="text-sm text-neg" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {saved && (
            <button className={btn} type="button" disabled={busy} onClick={() => update(true)}>
              {t("removeQuote")}
            </button>
          )}
          <button className={btnAccent} type="submit" disabled={busy}>
            {t("saveQuote")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function InternationalAccountCard({ account, bank }: { account: Account; bank: string | null }) {
  const t = useTranslations("pluggyInternational");
  const format = useFormatter();
  const [visible, setVisible] = useState(INITIAL_TRANSACTIONS);
  const money = (amount: number, currency: string) =>
    format.number(amount, { style: "currency", currency, currencyDisplay: "code" });
  const day = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" });
  return (
    <section className={`${card} gap-3`}>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold wrap-anywhere">{account.name}</h2>
          <p className="text-xs wrap-anywhere text-muted">{[bank, account.currency].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-muted">{t("bankBalance")}</p>
          <p className="font-semibold wrap-anywhere tabular-nums">
            {account.balance === null ? t("unavailable") : money(account.balance, account.currency)}
          </p>
        </div>
      </div>
      {account.stale && (
        <p className="text-xs text-warn">
          {t("stale", {
            date: format.dateTime(new Date(account.observedAt), { dateStyle: "medium", timeZone: "America/Sao_Paulo" }),
          })}
        </p>
      )}
      <details className="rounded-field border border-border">
        <summary className="cursor-pointer p-3 text-sm font-semibold">{t("transactions")}</summary>
        <div className="grid min-w-0 gap-2 border-t border-border px-3 py-2">
          {account.transactionsPartial && <p className="text-xs text-warn">{t("transactionsPartial")}</p>}
          {account.transactions.length === 0 && <p className="text-sm text-muted">{t("noTransactions")}</p>}
          <ul className="min-w-0 divide-y divide-border">
            {account.transactions.slice(0, visible).map((tx) => {
              const base = tx.originalCurrency === "BRL" ? account.currency : tx.originalCurrency;
              const target = tx.brlAmount === null ? account.currency : "BRL";
              return (
                <li key={tx.id} className="grid min-w-0 gap-1 py-2.5">
                  <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold wrap-anywhere">{tx.description}</p>
                      <time dateTime={tx.day} className="text-xs text-muted">
                        {day(tx.day)}
                      </time>
                    </div>
                    <div className="min-w-0 tabular-nums">
                      <p className="text-sm font-semibold wrap-anywhere">
                        {money(tx.originalAmount, tx.originalCurrency)}
                      </p>
                      {tx.accountAmount !== null &&
                        (tx.originalCurrency !== account.currency || tx.originalAmount !== tx.accountAmount) && (
                          <p className="text-xs wrap-anywhere text-muted">
                            {t("bookedAmount", { amount: money(tx.accountAmount, account.currency) })}
                          </p>
                        )}
                    </div>
                  </div>
                  {tx.effectiveRate !== null && (
                    <p className="text-xs text-muted">
                      {t("effective", {
                        rate: format.number(tx.effectiveRate, { maximumFractionDigits: 8 }),
                        target,
                        base,
                      })}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {account.transactions.length > visible && (
            <button
              className={`${btn} justify-self-start`}
              type="button"
              onClick={() => setVisible(visible + INITIAL_TRANSACTIONS)}
            >
              {t("moreTransactions")}
            </button>
          )}
        </div>
      </details>
    </section>
  );
}

export function PluggyInternationalAccounts({ result }: { result: Result }) {
  const t = useTranslations("pluggyInternational");
  const format = useFormatter();
  const router = useRouter();
  const toast = useToast();
  const [busy, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [currency, setCurrency] = useState<string | null>(null);
  const data = result.ok ? result.data : null;
  const rates = new Map(data?.rates.map((rate) => [rate.currency, rate]));
  const accounts = (data?.items ?? []).flatMap(({ name, accounts }) =>
    accounts.map((account) => ({ account, bank: name })),
  );
  const totals = new Map<string, { amount: number; known: number; unknown: number }>();
  for (const { account } of accounts) {
    const total = totals.get(account.currency) ?? { amount: 0, known: 0, unknown: 0 };
    if (account.balance === null) total.unknown++;
    else {
      total.amount += account.balance;
      total.known++;
    }
    totals.set(account.currency, total);
  }
  const currencies = [...new Set([...totals.keys(), ...rates.keys()])].sort();
  let estimatedBrl = 0;
  let convertedCount = 0;
  let missingCount = 0;
  for (const [code, total] of totals) {
    const rate = rates.get(code);
    if (rate && total.known > 0) {
      estimatedBrl += total.amount * rate.rate;
      convertedCount += total.known;
    }
    missingCount += total.unknown + (rate ? 0 : total.known);
  }
  const day = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" });
  const money = (amount: number, code: string) =>
    format.number(amount, { style: "currency", currency: code, currencyDisplay: "code" });

  function refresh() {
    setError(null);
    startRefresh(async () => {
      try {
        const response = await refreshPluggyInternational();
        if (!response.ok) setError(response.error);
        router.refresh();
      } catch {
        setError(t("errors.refresh"));
      }
    });
  }

  return (
    <div className={`${page} !max-w-5xl`}>
      <PageHeader title={t("title")} sub={t("description")}>
        <Link href="/contas" className={btn}>
          {t("back")}
        </Link>
        {data?.configured && (
          <button className={btnAccent} type="button" disabled={busy} onClick={refresh}>
            <Icon name="refresh" size={15} />
            {t(busy ? "working" : "refresh")}
          </button>
        )}
      </PageHeader>
      {(error || !result.ok) && (
        <p role="alert" className={`${card} text-sm text-neg`}>
          {error ?? (!result.ok ? result.error : null)}
        </p>
      )}
      {data && !data.configured && (
        <section className={`${card} items-start gap-3`}>
          <p className="text-sm text-muted">{t("configureHelp")}</p>
          <Link href="/conta#meu-pluggy" className={btn}>
            {t("configure")}
          </Link>
        </section>
      )}
      {data?.checkedAt && (
        <p className="text-sm text-muted">
          {t("lastChecked", {
            date: format.dateTime(new Date(data.checkedAt), {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "America/Sao_Paulo",
            }),
          })}
        </p>
      )}
      {data?.items.some(({ status }) => status === "failed" || status === "partial") && (
        <p role="status" className="text-sm text-muted">
          {t("partial")}
        </p>
      )}
      {data?.configured && accounts.length === 0 && (
        <p className={`${card} text-sm text-muted`}>{t(data.checkedAt ? "empty" : "firstFetch")}</p>
      )}

      {currencies.length > 0 && (
        <section className={`${card} gap-4`} aria-labelledby="international-totals">
          <div>
            <h2 id="international-totals" className="font-semibold">
              {t("totals")}
            </h2>
            {accounts.length > 0 && (
              <p className="mt-1 text-sm text-muted">
                {convertedCount > 0
                  ? t("convertedTotal", { amount: money(estimatedBrl, "BRL") })
                  : t("noConvertedTotal")}
              </p>
            )}
            {missingCount > 0 && <p className="text-xs text-muted">{t("omitted", { count: missingCount })}</p>}
            {accounts.some(({ account }) => account.stale && account.balance !== null) && (
              <p className="text-xs text-warn">{t("staleTotals")}</p>
            )}
          </div>
          <ul className="grid min-w-0 gap-2 sm:grid-cols-2">
            {currencies.map((code) => {
              const total = totals.get(code);
              const rate = rates.get(code);
              return (
                <li
                  key={code}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-field border border-border p-3"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className={`${tag} bg-surface-2 text-muted`}>{code}</span>
                      {total && total.known > 0 && (
                        <span className="text-sm font-semibold wrap-anywhere tabular-nums">
                          {money(total.amount, code)}
                        </span>
                      )}
                      {total && total.known === 0 && <span className="text-xs text-muted">{t("unavailable")}</span>}
                    </p>
                    {rate && (
                      <p className="mt-1 text-xs wrap-anywhere text-muted">
                        {t("savedRate", {
                          rate: format.number(rate.rate, { maximumFractionDigits: 8 }),
                          date: day(rate.quotedOn),
                        })}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    className={btn}
                    onClick={() => setCurrency(code)}
                    disabled={busy}
                    aria-label={t(rate ? "manageQuoteNamed" : "addQuoteNamed", { currency: code })}
                  >
                    {t(rate ? "manageQuote" : "addQuote")}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {accounts.map(({ account, bank }) => (
        <InternationalAccountCard key={account.id} account={account} bank={bank} />
      ))}
      {currency && (
        <RateEditor
          key={currency}
          currency={currency}
          saved={rates.get(currency)}
          onClose={() => setCurrency(null)}
          onSaved={() => {
            setCurrency(null);
            toast(t("saved"));
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
