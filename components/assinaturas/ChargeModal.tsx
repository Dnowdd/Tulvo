"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { listChargeCandidates, recordCharge, skipCharge, type ChargeCandidate } from "@/lib/actions/subscriptions";
import type { Locale } from "@/i18n/config";
import { fmt } from "@/lib/format";
import { fullDate, shortDate } from "@/lib/subscription-schedule";
import type { SubscriptionDTO } from "@/lib/subscriptions";
import { btn, btnAccent } from "@/lib/ui";

interface ChargeModalProps {
  subscription: SubscriptionDTO;
  onClose: () => void;
}

export function ChargeModal({ subscription, onClose }: ChargeModalProps) {
  const router = useRouter();
  const t = useTranslations("subscriptions.charge");
  const ts = useTranslations("subscriptions");
  const tc = useTranslations("common");
  const locale = useLocale() as Locale;
  const toast = useToast();
  const [amount, setAmount] = useState(subscription.nextAmount.toFixed(2));
  const [candidates, setCandidates] = useState<ChargeCandidate[] | null>(null);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    listChargeCandidates(subscription.id)
      .then((found) => {
        if (!active) return;
        setCandidates(found);
        const exact = found.find((item) => Math.abs(item.amount - subscription.nextAmount) < 0.005);
        if (exact) setSelected(`${exact.kind}:${exact.id}`);
      })
      .catch(() => active && setCandidates([]));
    return () => {
      active = false;
    };
  }, [subscription.id, subscription.nextAmount]);

  const run = async (action: () => Promise<void>, message: string) => {
    setError(null);
    setPending(true);
    try {
      await action();
      toast(message);
      router.refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : ts("saveFailed"));
      setPending(false);
    }
  };

  const pick = (candidate: ChargeCandidate | null) => {
    setSelected(candidate ? `${candidate.kind}:${candidate.id}` : "none");
    if (candidate) setAmount(candidate.amount.toFixed(2));
  };

  const link = candidates?.find((item) => `${item.kind}:${item.id}` === selected) ?? null;

  return (
    <Modal
      title={t("title")}
      description={t("description", { name: subscription.name, date: fullDate(subscription.nextChargeDate, locale) })}
      onClose={onClose}
      busy={pending}
      wide
    >
      <div className="flex flex-col gap-4">
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4 disabled:opacity-70">
          <div className="max-w-60">
            <CurrencyInput id="charge-amount" label={t("amount")} value={amount} onValueChange={setAmount} min={0} />
          </div>
          <div>
            <div className="mb-2 text-[13px] font-semibold text-muted">{t("link")}</div>
            {candidates === null ? (
              <p className="rounded-field bg-surface-2 px-3.5 py-3 text-sm text-faint">{t("searching")}</p>
            ) : (
              <div className="grid gap-2" role="radiogroup" aria-label={t("groupLabel")}>
                {candidates.map((candidate) => {
                  const key = `${candidate.kind}:${candidate.id}`;
                  const checked = selected === key;
                  return (
                    <label
                      key={key}
                      className={`flex cursor-pointer items-center gap-3 rounded-field border px-3.5 py-2.75 transition-colors ${checked ? "border-pos bg-pos-soft" : "border-border bg-surface hover:bg-surface-hover"}`}
                    >
                      <input
                        type="radio"
                        name="charge-link"
                        checked={checked}
                        onChange={() => pick(candidate)}
                        className="size-4 shrink-0 accent-accent"
                      />
                      <span className="text-faint">
                        <Icon name={candidate.kind === "card" ? "card" : "wallet"} size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-text">{candidate.description}</span>
                        <span className="block text-xs text-muted">
                          {candidate.source} · {shortDate(candidate.date, locale)}
                        </span>
                      </span>
                      <span className="text-sm font-semibold text-text tabular-nums">{fmt(candidate.amount)}</span>
                    </label>
                  );
                })}
                <label
                  className={`flex cursor-pointer items-center gap-3 rounded-field border px-3.5 py-2.75 transition-colors ${selected === "none" ? "border-accent bg-accent-soft" : "border-border bg-surface hover:bg-surface-hover"}`}
                >
                  <input
                    type="radio"
                    name="charge-link"
                    checked={selected === "none"}
                    onChange={() => pick(null)}
                    className="size-4 shrink-0 accent-accent"
                  />
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold text-text">{t("unlinked")}</span>
                    <span className="block text-xs text-muted">
                      {candidates.length ? t("noneMatch") : t("noneFound")}
                    </span>
                  </span>
                </label>
              </div>
            )}
          </div>
        </fieldset>

        {error && (
          <div className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] font-semibold text-neg" role="alert">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.25 border-t border-border pt-4">
          <button
            type="button"
            className={btn}
            disabled={pending}
            onClick={() => run(() => skipCharge(subscription.id), t("skipped"))}
          >
            {t("skip")}
          </button>
          <div className="flex-1" />
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {tc("actions.cancel")}
          </button>
          <button
            type="button"
            className={`${btnAccent} disabled:opacity-65`}
            disabled={pending || candidates === null || selected === ""}
            onClick={() =>
              run(
                () =>
                  recordCharge(subscription.id, {
                    amount: Number(amount.replace(",", ".")) || 0,
                    link: link ? { kind: link.kind, id: link.id } : null,
                  }),
                t("recorded"),
              )
            }
          >
            {t("submit")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
