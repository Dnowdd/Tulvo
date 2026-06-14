"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { guardarCofrinho, resgatarCofrinho } from "@/lib/actions/cofrinhos";
import type { CofrinhoDTO } from "@/lib/cofrinho-types";
import type { AccountOption } from "@/lib/transactions";
import { btn, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

type Action = "guardar" | "resgatar";

const actionOptions = [
  { value: "guardar", label: "Guardar" },
  { value: "resgatar", label: "Resgatar" },
] as const;

interface CofrinhoActionsModalProps {
  cofrinho: CofrinhoDTO;
  accounts: AccountOption[];
  initialAction?: Action;
  onClose: () => void;
}

export function CofrinhoActionsModal({ cofrinho, accounts, initialAction = "guardar", onClose }: CofrinhoActionsModalProps) {
  const router = useRouter();
  const [action, setAction] = useState<Action>(initialAction);
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      const value = Number(amount.replace(",", "."));
      if (action === "guardar") await guardarCofrinho(cofrinho.id, value, accountId);
      else await resgatarCofrinho(cofrinho.id, value, accountId);
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo deu errado. Tente novamente.");
      setPending(false);
    }
  };

  return (
    <Modal title={cofrinho.name} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className="flex items-center justify-between rounded-field bg-surface-2 px-3.5 py-3">
          <span className="text-[13px] font-semibold text-muted">Saldo do cofrinho</span>
          <Money value={cofrinho.balance} size={18} weight={700} />
        </div>

        <Segmented value={action} options={actionOptions} onChange={setAction} />

        <div className={field}>
          <label className={fieldLabel} htmlFor="cofrinho-amount"><span>{action === "guardar" ? "Quanto guardar" : "Quanto resgatar"}</span></label>
          <div className={inputWrap}>
            <span className="text-sm font-semibold text-faint">R$</span>
            <input className={`${input} tabular-nums`} id="cofrinho-amount" type="number" step="0.01" min="0.01" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
        </div>

        <div className={field}>
          <label className={fieldLabel} htmlFor="cofrinho-account"><span>{action === "guardar" ? "Debitar da conta" : "Creditar na conta"}</span></label>
          <div className={inputWrap}>
            <select className={`${input} cursor-pointer appearance-none`} id="cofrinho-account" value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>{account.name}</option>
              ))}
            </select>
          </div>
        </div>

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
            {action === "guardar" ? "Guardar" : "Resgatar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
