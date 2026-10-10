"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { settleDebt } from "@/lib/actions/debts";
import type { DebtDTO } from "@/lib/debts";
import type { AccountOption } from "@/lib/transactions";
import { btn, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

interface SettleDebtModalProps {
  debt: DebtDTO;
  accounts: AccountOption[];
  onClose: () => void;
}

export function SettleDebtModal({ debt, accounts, onClose }: SettleDebtModalProps) {
  const router = useRouter();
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
      setError(err instanceof Error ? err.message : "Algo deu errado. Tente novamente.");
      setPending(false);
    }
  };

  return (
    <Modal title={receiving ? "Marcar como recebido" : "Marcar como pago"} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className="flex items-center justify-between rounded-field bg-surface-2 px-3.5 py-3">
          <span className="min-w-0 truncate text-[13px] font-semibold text-muted">{debt.counterpart}</span>
          <Money value={debt.amount} size={18} weight={700} color={receiving ? "var(--pos)" : "var(--neg)"} />
        </div>

        <div className={field}>
          <label className={fieldLabel} htmlFor="settle-account">
            <span>{receiving ? "Creditar na conta (opcional)" : "Debitar da conta (opcional)"}</span>
          </label>
          <div className={inputWrap}>
            <select
              className={`${input} cursor-pointer appearance-none`}
              id="settle-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
            >
              <option value="">Só marcar como {receiving ? "recebido" : "pago"}</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
          </div>
          <span className="text-[11.5px] text-faint">
            {accountId
              ? `Lança uma movimentação ${receiving ? "de entrada" : "de saída"} na conta.`
              : "Não movimenta nenhuma conta."}
          </span>
        </div>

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
            Cancelar
          </button>
          <button
            type="submit"
            className="flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:brightness-[1.07] active:scale-[0.97] disabled:cursor-default disabled:opacity-65"
            disabled={pending}
          >
            {pending && (
              <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            )}
            Confirmar
          </button>
        </div>
      </form>
    </Modal>
  );
}
