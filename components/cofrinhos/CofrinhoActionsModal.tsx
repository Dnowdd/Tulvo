"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { DatePicker } from "@/components/ui/DatePicker";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { useToast } from "@/components/ui/ToastProvider";
import { guardarCofrinho, resgatarCofrinho } from "@/lib/actions/cofrinhos";
import type { CofrinhoDTO } from "@/lib/cofrinho-types";
import type { AccountOption } from "@/lib/transactions";
import { todayIso } from "@/lib/dates";
import { btn, btnAccent } from "@/lib/ui";

type Action = "guardar" | "resgatar";

interface CofrinhoActionsModalProps {
  cofrinho: CofrinhoDTO;
  accounts: AccountOption[];
  initialAction?: Action;
  onClose: () => void;
}

export function CofrinhoActionsModal({
  cofrinho,
  accounts,
  initialAction = "guardar",
  onClose,
}: CofrinhoActionsModalProps) {
  const router = useRouter();
  const t = useTranslations("cofrinhos.actionsModal");
  const tc = useTranslations("common");
  const toast = useToast();
  const inFlight = useRef(false);
  const [action, setAction] = useState<Action>(initialAction);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIso());
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const value = Number(amount);
  const nextBalance =
    amount && Number.isFinite(value) ? cofrinho.balance + (action === "guardar" ? value : -value) : cofrinho.balance;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    setError(null);
    if (!Number.isFinite(value) || value <= 0) {
      setError(t("errors.amountPositive"));
      return;
    }
    if (action === "resgatar" && value > cofrinho.balance) {
      setError(t("errors.withdrawTooHigh"));
      return;
    }
    if (!accountId) {
      setError(t("errors.accountRequired"));
      return;
    }
    inFlight.current = true;
    setPending(true);
    try {
      if (action === "guardar") await guardarCofrinho(cofrinho.id, value, accountId, date);
      else await resgatarCofrinho(cofrinho.id, value, accountId, date);
      toast(action === "guardar" ? t("toast.deposited") : t("toast.withdrawn"));
      router.refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tc("errors.generic"));
      setPending(false);
      inFlight.current = false;
    }
  };

  const actionOptions = [
    { value: "guardar", label: t("actions.deposit") },
    { value: "resgatar", label: t("actions.withdraw") },
  ] as const;

  return (
    <Modal title={cofrinho.name} onClose={onClose} busy={pending}>
      {accounts.length === 0 ? (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-muted">{t("noAccounts.description")}</p>
          <div className="flex justify-end gap-2">
            <button type="button" className={btn} onClick={onClose}>
              {tc("actions.close")}
            </button>
            <Link className={btnAccent} href="/contas" onClick={onClose}>
              {t("noAccounts.action")}
            </Link>
          </div>
        </div>
      ) : (
        <form className="flex flex-col gap-3 [&_div.h-11\.5]:h-10" onSubmit={handleSubmit}>
          <fieldset disabled={pending} className="flex min-w-0 flex-col gap-3 disabled:opacity-70">
            <div className="flex items-center justify-between rounded-xl bg-surface-2 p-3">
              <span className="text-xs text-muted">{t("availableBalance")}</span>
              <Money value={cofrinho.balance} size={17} weight={700} />
            </div>
            <Segmented
              value={action}
              options={actionOptions}
              onChange={(next) => {
                setAction(next);
                setError(null);
              }}
            />
            {action === "resgatar" && cofrinho.balance <= 0 && (
              <p className="rounded-lg bg-surface-2 p-3 text-xs text-muted">{t("noBalance")}</p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <CurrencyInput
                id="cofrinho-amount"
                label={action === "guardar" ? t("fields.depositAmount") : t("fields.withdrawAmount")}
                value={amount}
                onValueChange={setAmount}
                min={0.01}
                required
              />
              <div className="flex flex-col gap-2">
                <label className="text-[13px] font-semibold text-muted" htmlFor="cofrinho-date">
                  {t("fields.date")}
                </label>
                <DatePicker id="cofrinho-date" value={date} onChange={setDate} required variant="compact" />
              </div>
            </div>
            <SearchableSelect
              id="cofrinho-account"
              label={action === "guardar" ? t("fields.debitAccount") : t("fields.creditAccount")}
              value={accountId}
              options={accounts.map((account) => ({ value: account.id, label: account.name, sublabel: account.bank }))}
              onChange={setAccountId}
              required
              disabled={pending}
            />
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted">
                {action === "guardar" ? t("balanceAfterDeposit") : t("balanceAfterWithdraw")}
              </span>
              <Money value={nextBalance} size={14} color={nextBalance < 0 ? "var(--neg)" : "var(--text)"} />
            </div>
          </fieldset>
          {error && (
            <div className="rounded-lg bg-neg-soft p-3 text-xs text-neg" role="alert">
              {error}
            </div>
          )}
          <div className="mt-1 flex justify-end gap-2">
            <button type="button" className={btn} onClick={onClose} disabled={pending}>
              {tc("actions.cancel")}
            </button>
            <button type="submit" className={`${btnAccent} disabled:opacity-60`} disabled={pending}>
              {pending ? tc("actions.saving") : action === "guardar" ? t("actions.deposit") : t("actions.withdraw")}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
