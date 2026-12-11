"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { DatePicker } from "@/components/ui/DatePicker";
import { HelpTip } from "@/components/ui/HelpTip";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { useToast } from "@/components/ui/ToastProvider";
import { adjustCofrinhoBalance, recordCofrinhoYield } from "@/lib/actions/cofrinhos";
import type { CofrinhoDTO } from "@/lib/cofrinho-types";
import { todayIso } from "@/lib/dates";
import { btn, btnAccent } from "@/lib/ui";

type BalanceAction = "yield" | "adjust";
const cents = (value: number) => Math.round(value * 100) / 100;

interface CofrinhoBalanceModalProps {
  cofrinho: CofrinhoDTO;
  initialAction?: BalanceAction;
  onClose: () => void;
}

export function CofrinhoBalanceModal({ cofrinho, initialAction = "yield", onClose }: CofrinhoBalanceModalProps) {
  const router = useRouter();
  const t = useTranslations("cofrinhos.balanceModal");
  const tc = useTranslations("common");
  const toast = useToast();
  const inFlight = useRef(false);
  const [action, setAction] = useState<BalanceAction>(initialAction);
  const [amount, setAmount] = useState(initialAction === "adjust" ? String(cofrinho.balance) : "");
  const [gross, setGross] = useState<string | null>(null);
  const [date, setDate] = useState(todayIso());
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isAdjust = action === "adjust";
  const value = Number(amount);
  const valid = amount.trim() !== "" && Number.isFinite(value) && value >= 0;
  const nextBalance = valid ? (isAdjust ? value : cofrinho.balance + value) : cofrinho.balance;
  const difference = cents(nextBalance - cofrinho.balance);
  const grossOffset = cents(cofrinho.grossBalance - cofrinho.balance);
  const grossInput = gross ?? (valid ? String(cents(nextBalance + (nextBalance === 0 ? 0 : grossOffset))) : "");
  const grossValue = Number(grossInput);
  const nextGross =
    isAdjust && grossInput.trim() !== "" && Number.isFinite(grossValue) ? grossValue : cents(nextBalance + grossOffset);
  const grossChanged = isAdjust && gross !== null && cents(grossValue) !== cofrinho.grossBalance;

  const save = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      if (action === "yield") await recordCofrinhoYield(cofrinho.id, value, date);
      else await adjustCofrinhoBalance(cofrinho.id, value, date, cofrinho.balance, gross !== null ? grossValue : null);
      toast(action === "yield" ? t("toast.yield") : difference === 0 ? t("toast.gross") : t("toast.adjusted"));
      router.refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("errors.saveFailed"));
      setPending(false);
      inFlight.current = false;
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setError(null);
    if (!valid || (action === "yield" && value <= 0)) {
      setError(action === "yield" ? t("errors.yieldPositive") : t("errors.balanceNonNegative"));
      return;
    }
    if (isAdjust && gross !== null && (gross.trim() === "" || !Number.isFinite(grossValue) || grossValue < value)) {
      setError(t("errors.grossBelowNet"));
      return;
    }
    if (difference === 0 && !grossChanged) {
      setError(t("errors.sameBalance"));
      return;
    }
    if (isAdjust && difference !== 0) setConfirm(true);
    else void save();
  };

  const switchAction = (next: BalanceAction) => {
    setAction(next);
    setAmount(next === "adjust" ? String(cofrinho.balance) : "");
    setGross(null);
    setError(null);
  };

  const options = [
    { value: "yield", label: t("options.yield") },
    { value: "adjust", label: t("options.adjust") },
  ] as const;

  if (confirm)
    return (
      <Modal
        key="balance-confirm"
        title={t("confirm.title")}
        onClose={() => setConfirm(false)}
        busy={pending}
        role="alertdialog"
        description={t("confirm.description", { name: cofrinho.name })}
      >
        <div className="space-y-3 rounded-xl border border-border bg-surface-2 p-3 text-sm">
          <div className="flex justify-between gap-3">
            <span className="text-muted">{t("confirm.currentNet")}</span>
            <Money value={cofrinho.balance} size={14} />
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-muted">{t("confirm.newNet")}</span>
            <Money value={nextBalance} size={14} weight={700} />
          </div>
          {nextGross !== nextBalance && (
            <div className="flex justify-between gap-3">
              <span className="text-muted">{t("confirm.newGross")}</span>
              <Money value={nextGross} size={14} />
            </div>
          )}
          <div className="flex justify-between gap-3 border-t border-border pt-3">
            <span className="text-muted">{t("confirm.ledgerAdjustment")}</span>
            <Money value={difference} size={14} color={difference >= 0 ? "var(--pos)" : "var(--neg)"} />
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted">{t("confirm.note")}</p>
        {error && (
          <p className="mt-3 rounded-lg bg-neg-soft p-3 text-xs text-neg" role="alert">
            {error}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={btn} data-autofocus disabled={pending} onClick={() => setConfirm(false)}>
            {tc("actions.back")}
          </button>
          <button
            type="button"
            className={`${btnAccent} disabled:opacity-60`}
            disabled={pending}
            onClick={() => void save()}
          >
            {pending ? t("confirm.adjusting") : t("confirm.submit")}
          </button>
        </div>
      </Modal>
    );

  const dateField = (
    <div className="flex flex-col gap-2">
      <label htmlFor="cofrinho-balance-date" className="text-[13px] font-semibold text-muted">
        {t("fields.date")}
      </label>
      <DatePicker id="cofrinho-balance-date" value={date} onChange={setDate} required variant="compact" />
    </div>
  );

  return (
    <Modal key="balance-form" title={cofrinho.name} description={t("description")} onClose={onClose} busy={pending}>
      <form onSubmit={submit} className="flex flex-col gap-3 [&_div.h-11\.5]:h-10">
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-3 disabled:opacity-70">
          <Segmented value={action} options={options} onChange={switchAction} />
          <p className="text-xs leading-relaxed text-muted">{isAdjust ? t("hints.adjust") : t("hints.yield")}</p>
          {isAdjust ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <CurrencyInput
                  id="cofrinho-balance-amount"
                  label={t("fields.net")}
                  value={amount}
                  onValueChange={setAmount}
                  required
                  labelAside={<HelpTip label={t("help.netLabel")}>{t("help.netText")}</HelpTip>}
                />
                <CurrencyInput
                  id="cofrinho-balance-gross"
                  label={t("fields.gross")}
                  value={grossInput}
                  onValueChange={(raw) => {
                    if (raw !== grossInput) setGross(raw);
                  }}
                  labelAside={<HelpTip label={t("help.grossLabel")}>{t("help.grossText")}</HelpTip>}
                />
              </div>
              {dateField}
            </>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <CurrencyInput
                id="cofrinho-balance-amount"
                label={t("fields.yieldNet")}
                value={amount}
                onValueChange={setAmount}
                required
              />
              {dateField}
            </div>
          )}
          <div className="space-y-2 rounded-xl bg-surface-2 p-3 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-muted">{t("summary.current")}</span>
              <Money value={cofrinho.balance} size={13} />
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted">{isAdjust ? t("summary.afterAdjust") : t("summary.afterYield")}</span>
              <Money value={nextBalance} size={15} weight={700} />
            </div>
            {nextGross > nextBalance && (
              <div className="flex justify-between gap-2">
                <span className="text-muted">{t("summary.gross")}</span>
                <Money value={nextGross} size={13} color="var(--muted)" />
              </div>
            )}
            {valid && isAdjust && difference !== 0 && (
              <div className="flex justify-between gap-2 border-t border-border pt-2">
                <span className="text-muted">{t("summary.netDifference")}</span>
                <Money value={difference} size={13} color={difference >= 0 ? "var(--pos)" : "var(--neg)"} />
              </div>
            )}
          </div>
        </fieldset>
        {error && (
          <p className="rounded-lg bg-neg-soft p-3 text-xs text-neg" role="alert">
            {error}
          </p>
        )}
        <div className="mt-1 flex justify-end gap-2">
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {tc("actions.cancel")}
          </button>
          <button type="submit" className={`${btnAccent} disabled:opacity-60`} disabled={pending}>
            <Icon name={isAdjust ? "check" : "trend"} size={15} />
            {pending
              ? tc("actions.saving")
              : isAdjust
                ? difference === 0 && grossChanged
                  ? t("submit.saveGross")
                  : t("submit.review")
                : t("submit.yield")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
