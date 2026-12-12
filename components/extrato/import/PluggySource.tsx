"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BankBadge } from "@/components/ui/BankBadge";
import { DatePicker } from "@/components/ui/DatePicker";
import { Icon } from "@/components/ui/Icon";
import { listPluggyAccounts, type PluggyAccountOption } from "@/lib/actions/pluggy";
import { isoDay } from "@/lib/dates";
import { pluggyToday } from "@/lib/pluggy/statement";
import { btn } from "@/lib/ui";
import { ImportError, ImportField } from "./ImportFields";

const DAY_MS = 86_400_000;
const presets = [7, 30, 90, "custom"] as const;
type Preset = (typeof presets)[number];

function daysAgo(days: number) {
  return isoDay(new Date(Date.parse(pluggyToday()) - days * DAY_MS));
}

function customStart(input?: string) {
  if (!input || input < daysAgo(365) || input > pluggyToday()) return;
  const value = Date.parse(input);
  if (Number.isFinite(value) && isoDay(new Date(value)) === input) return input;
}

export function PluggySetup() {
  const t = useTranslations("statementImport.pluggy");
  return (
    <div className="grid justify-items-start gap-3 rounded-field bg-surface-2 p-4">
      <p className="text-sm leading-relaxed text-muted">{t("setup")}</p>
      <Link href="/conta#meu-pluggy" className={btn}>
        <Icon name="plug" size={15} /> {t("configure")}
      </Link>
    </div>
  );
}

export function PluggySource({
  accountId,
  onAccountChange,
  initialAccountId,
  initialFrom,
  disabled,
}: {
  accountId: string;
  onAccountChange: (accountId: string) => void;
  initialAccountId?: string;
  initialFrom?: string;
  disabled: boolean;
}) {
  const t = useTranslations("statementImport.pluggy");
  const initialDate = customStart(initialFrom);
  const [accounts, setAccounts] = useState<PluggyAccountOption[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [preset, setPreset] = useState<Preset>(initialDate ? "custom" : 30);
  const [from, setFrom] = useState(() => initialDate ?? daysAgo(30));
  const [to, setTo] = useState(() => pluggyToday());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void listPluggyAccounts()
      .then((result) => {
        if (!active) return;
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setAccounts(result.data);
        onAccountChange(
          result.data.find(({ id }) => id === initialAccountId)?.id ??
            (result.data.length === 1 ? result.data[0].id : ""),
        );
      })
      .catch(() => {
        if (active) setError(t("loadError"));
      });
    return () => {
      active = false;
    };
  }, [attempt, initialAccountId, onAccountChange, t]);

  const validAccount = accounts?.some(({ id }) => id === accountId);
  const today = pluggyToday();

  return (
    <div className="grid gap-4">
      <fieldset disabled={disabled} className="min-w-0">
        <legend className="mb-2 text-sm font-semibold text-text">{t("bankAccount")}</legend>
        {error ? (
          <div className="grid justify-items-start gap-2">
            <ImportError>{error}</ImportError>
            <button
              type="button"
              className={btn}
              onClick={() => {
                setError(null);
                setAttempt((value) => value + 1);
              }}
            >
              {t("retry")}
            </button>
          </div>
        ) : accounts === null ? (
          <p role="status" className="rounded-field bg-surface-2 px-3 py-4 text-sm text-muted">
            {t("loadingAccounts")}
          </p>
        ) : accounts.length ? (
          <div className="divide-y divide-border overflow-hidden rounded-field border border-border">
            {accounts.map((account) => {
              const lastDigits = account.number.replace(/\D/g, "").slice(-4);
              return (
                <label
                  key={account.id}
                  className="flex min-w-0 cursor-pointer items-center gap-3 bg-surface px-3 py-2.5 hover:bg-surface-2 has-checked:bg-accent-soft"
                >
                  <BankBadge bank={account.name} size={34} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-sm font-semibold text-text">{account.name}</span>
                    {lastDigits && (
                      <span className="block pt-0.5 text-xs text-muted">{t("ending", { lastDigits })}</span>
                    )}
                  </span>
                  <input
                    type="radio"
                    name="bank-account"
                    value={account.id}
                    checked={accountId === account.id}
                    onChange={() => onAccountChange(account.id)}
                    className="size-4 shrink-0 accent-accent focus-visible:ring-2 focus-visible:ring-accent"
                  />
                </label>
              );
            })}
          </div>
        ) : (
          <div className="grid justify-items-start gap-2 rounded-field bg-surface-2 px-3 py-4">
            <p className="text-sm text-muted">{t("emptyAccounts")}</p>
            <Link href="/conta#meu-pluggy" className={btn}>
              {t("configure")}
            </Link>
          </div>
        )}
      </fieldset>
      {validAccount && (
        <fieldset disabled={disabled} className="grid min-w-0 gap-2">
          <legend className="mb-2 text-sm font-semibold text-text">{t("period")}</legend>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((option) => (
              <button
                key={option}
                type="button"
                className={`${btn} !h-9 !px-3 !text-xs focus-visible:ring-2 focus-visible:ring-accent ${preset === option ? "!bg-accent-soft !text-accent-soft-text ring-1 ring-accent/50" : ""}`}
                aria-pressed={preset === option}
                onClick={() => setPreset(option)}
              >
                {option === "custom" ? t("customPeriod") : t("lastDays", { days: option })}
              </button>
            ))}
          </div>
          {preset === "custom" && (
            <div className="mt-1 grid grid-cols-2 gap-3">
              <ImportField label={t("from")}>
                <DatePicker value={from} onChange={setFrom} max={to} min={daysAgo(365)} disabled={disabled} />
              </ImportField>
              <ImportField label={t("to")}>
                <DatePicker value={to} onChange={setTo} min={from} max={today} disabled={disabled} />
              </ImportField>
            </div>
          )}
          <input type="hidden" name="pluggy-from" value={preset === "custom" ? from : daysAgo(preset - 1)} />
          <input type="hidden" name="pluggy-to" value={preset === "custom" ? to : today} />
        </fieldset>
      )}
    </div>
  );
}
