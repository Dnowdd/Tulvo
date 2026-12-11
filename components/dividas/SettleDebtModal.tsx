"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { settleDebt } from "@/lib/actions/debts";
import type { DebtDTO } from "@/lib/debts";
import type { AccountOption } from "@/lib/transactions";
import { btn } from "@/lib/ui";

interface SettleDebtModalProps {
  debt: DebtDTO;
  accounts: AccountOption[];
  onClose: () => void;
}

export function SettleDebtModal({ debt, accounts, onClose }: SettleDebtModalProps) {
  const router = useRouter();
  const t = useTranslations("debts.settleModal");
  const tc = useTranslations("common");
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const receiving = debt.kind === "A_RECEBER";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      await settleDebt(debt.id, accountId || null);
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : tc("errors.generic"));
      setPending(false);
    }
  };

  return (
    <Modal title={receiving ? t("titleReceived") : t("titlePaid")} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className="flex items-center justify-between rounded-field bg-surface-2 px-3.5 py-3">
          <span className="min-w-0 truncate text-[13px] font-semibold text-muted">{debt.counterpart}</span>
          <Money value={debt.amount} size={18} weight={700} color={receiving ? "var(--pos)" : "var(--neg)"} />
        </div>

        <FieldSelect
          id="settle-account"
          label={receiving ? t("creditAccount") : t("debitAccount")}
          value={accountId}
          onChange={setAccountId}
          emptyLabel={receiving ? t("onlyMarkReceived") : t("onlyMarkPaid")}
          options={accounts.map((account) => ({ value: account.id, label: account.name }))}
          hint={
            <span className="text-[11.5px] text-faint">
              {accountId ? (receiving ? t("hintIncoming") : t("hintOutgoing")) : t("hintNone")}
            </span>
          }
        />

        {error && (
          <div
            className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] leading-[1.45] font-semibold text-neg"
            role="alert"
          >
            {error}
          </div>
        )}

        <div className="mt-1.5 flex items-center justify-end gap-2.25">
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {tc("actions.cancel")}
          </button>
          <button
            type="submit"
            className="flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:brightness-[1.07] active:scale-[0.97] disabled:cursor-default disabled:opacity-65"
            disabled={pending}
          >
            {pending && (
              <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            )}
            {tc("actions.confirm")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
