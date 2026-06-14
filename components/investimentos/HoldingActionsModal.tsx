"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { contributeHolding, redeemHolding, updateHoldingValue } from "@/lib/actions/investments";
import type { HoldingDTO } from "@/lib/investments";
import type { AccountOption } from "@/lib/transactions";
import { btn, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

type Action = "aportar" | "resgatar" | "atualizar";

const actionOptions = [
  { value: "aportar", label: "Aportar" },
  { value: "resgatar", label: "Resgatar" },
  { value: "atualizar", label: "Atualizar valor" },
] as const;

interface HoldingActionsModalProps {
  holding: HoldingDTO;
  accounts: AccountOption[];
  onClose: () => void;
}

export function HoldingActionsModal({ holding, accounts, onClose }: HoldingActionsModalProps) {
  const router = useRouter();
  const [action, setAction] = useState<Action>("aportar");
  const [amount, setAmount] = useState("");
  const [newValue, setNewValue] = useState(String(holding.value));
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      const account = accountId || null;
      const value = Number(amount.replace(",", "."));
      if (action === "aportar") await contributeHolding(holding.id, value, account);
      else if (action === "resgatar") await redeemHolding(holding.id, value, account);
      else await updateHoldingValue(holding.id, Number(newValue.replace(",", ".")));
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo deu errado. Tente novamente.");
      setPending(false);
    }
  };

  return (
    <Modal title={holding.name} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className="flex items-center justify-between rounded-field bg-surface-2 px-3.5 py-3">
          <span className="text-[13px] font-semibold text-muted">Valor atual</span>
          <Money value={holding.value} size={18} weight={700} />
        </div>

        <Segmented value={action} options={actionOptions} onChange={setAction} />

        {action === "atualizar" ? (
          <div className={field}>
            <label className={fieldLabel} htmlFor="holding-newvalue"><span>Novo valor de mercado</span></label>
            <div className={inputWrap}>
              <span className="text-sm font-semibold text-faint">R$</span>
              <input className={`${input} tabular-nums`} id="holding-newvalue" type="number" step="0.01" min="0.01" value={newValue} onChange={(e) => setNewValue(e.target.value)} required />
            </div>
          </div>
        ) : (
          <>
            <div className={field}>
              <label className={fieldLabel} htmlFor="holding-amount"><span>{action === "aportar" ? "Quanto aportar" : "Quanto resgatar"}</span></label>
              <div className={inputWrap}>
                <span className="text-sm font-semibold text-faint">R$</span>
                <input className={`${input} tabular-nums`} id="holding-amount" type="number" step="0.01" min="0.01" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} required />
              </div>
            </div>
            <div className={field}>
              <label className={fieldLabel} htmlFor="holding-account"><span>{action === "aportar" ? "Debitar da conta (opcional)" : "Creditar na conta (opcional)"}</span></label>
              <div className={inputWrap}>
                <select className={`${input} cursor-pointer appearance-none`} id="holding-account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                  <option value="">Não movimentar conta</option>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>{account.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </>
        )}

        {error && (
          <div className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] leading-[1.45] font-semibold text-neg" role="alert">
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
            {pending && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
            {action === "aportar" ? "Aportar" : action === "resgatar" ? "Resgatar" : "Atualizar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
