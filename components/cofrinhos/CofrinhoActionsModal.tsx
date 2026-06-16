"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { guardarCofrinho, resgatarCofrinho } from "@/lib/actions/cofrinhos";
import type { CofrinhoDTO } from "@/lib/cofrinho-types";
import type { AccountOption } from "@/lib/transactions";
import { todayIso } from "@/lib/dates";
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
  const [date, setDate] = useState(todayIso());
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
      if (action === "guardar") await guardarCofrinho(cofrinho.id, value, accountId, date);
      else await resgatarCofrinho(cofrinho.id, value, accountId, date);
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo deu errado. Tente novamente.");
      setPending(false);
    }
  };

  const accountOptions = accounts.map((a) => ({ value: a.id, label: a.name, sublabel: a.bank }));

  return (
    <Modal title={cofrinho.name} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className="flex items-center justify-between rounded-field bg-surface-2 px-3.5 py-3">
          <span className="text-[13px] font-semibold text-muted">Saldo do cofrinho</span>
          <Money value={cofrinho.balance} size={18} weight={700} />
        </div>

        <Segmented value={action} options={actionOptions} onChange={setAction} />

        <div className="grid grid-cols-2 gap-3">
          <CurrencyInput
            id="cofrinho-amount"
            label={action === "guardar" ? "Quanto guardar" : "Quanto resgatar"}
            value={amount}
            onValueChange={setAmount}
            min={0.01}
            required
          />
          <div className={field}>
            <label className={fieldLabel} htmlFor="cofrinho-date"><span>Data</span></label>
            <div className={inputWrap}>
              <input className={input} id="cofrinho-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
          </div>
        </div>

        <FieldSelect
          id="cofrinho-account"
          label={action === "guardar" ? "Debitar da conta" : "Creditar na conta"}
          value={accountId}
          options={accountOptions}
          onChange={setAccountId}
          required
        />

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
