"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { contributeHolding, redeemHolding, updateHoldingValue } from "@/lib/actions/investments";
import type { HoldingDTO } from "@/lib/investments";
import type { AccountOption } from "@/lib/transactions";
import { btn } from "@/lib/ui";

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

  const accountOptions = accounts.map((a) => ({ value: a.id, label: a.name, sublabel: a.bank }));

  return (
    <Modal title={holding.name} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className="flex items-center justify-between rounded-field bg-surface-2 px-3.5 py-3">
          <span className="text-[13px] font-semibold text-muted">Valor atual</span>
          <Money value={holding.value} size={18} weight={700} />
        </div>

        <Segmented value={action} options={actionOptions} onChange={setAction} />

        {action === "atualizar" ? (
          <CurrencyInput
            id="holding-newvalue"
            label="Novo valor de mercado"
            value={newValue}
            onValueChange={setNewValue}
            min={0.01}
            required
          />
        ) : (
          <>
            <CurrencyInput
              id="holding-amount"
              label={action === "aportar" ? "Quanto aportar" : "Quanto resgatar"}
              value={amount}
              onValueChange={setAmount}
              min={0.01}
              required
            />
            <FieldSelect
              id="holding-account"
              label={action === "aportar" ? "Debitar da conta (opcional)" : "Creditar na conta (opcional)"}
              value={accountId}
              options={accountOptions}
              onChange={setAccountId}
              emptyLabel="Não movimentar conta"
            />
          </>
        )}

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
            {action === "aportar" ? "Aportar" : action === "resgatar" ? "Resgatar" : "Atualizar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
