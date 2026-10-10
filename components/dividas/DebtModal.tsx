"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Segmented } from "@/components/ui/Segmented";
import { createDebt, deleteDebt, updateDebt } from "@/lib/actions/debts";
import type { DebtDTO } from "@/lib/debts";
import { DebtKind } from "@/lib/generated/prisma/enums";
import { btn, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

const kindOptions = [
  { value: "A_RECEBER", label: "A receber" },
  { value: "A_PAGAR", label: "A pagar" },
] as const;

interface DebtModalProps {
  debt: DebtDTO | null;
  onClose: () => void;
}

export function DebtModal({ debt, onClose }: DebtModalProps) {
  const router = useRouter();
  const [kind, setKind] = useState<DebtKind>(debt?.kind ?? "A_RECEBER");
  const [counterpart, setCounterpart] = useState(debt?.counterpart ?? "");
  const [amount, setAmount] = useState(debt ? String(debt.amount) : "");
  const [description, setDescription] = useState(debt?.description ?? "");
  const [dueDate, setDueDate] = useState(debt?.dueDate ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setPending(true);
    try {
      await action();
      router.refresh();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo deu errado. Tente novamente.");
      setPending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const data = {
      kind,
      counterpart,
      description,
      amount: Number(amount.replace(",", ".")) || 0,
      dueDate: dueDate || null,
    };
    run(() => (debt ? updateDebt(debt.id, data) : createDebt(data)));
  };

  const handleDelete = () => {
    if (!debt || pending) return;
    setConfirmDelete(true);
  };

  if (confirmDelete && debt) {
    return (
      <ConfirmDialog
        title="Excluir dívida?"
        description={
          <>
            A dívida de {debt.counterpart} será excluída.{" "}
            {debt.settled && "A baixa lançada na conta também será revertida. "}
          </>
        }
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await deleteDebt(debt.id);
          router.refresh();
          onClose();
        }}
      />
    );
  }

  return (
    <Modal title={debt ? "Editar dívida" : "Nova dívida"} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <Segmented value={kind} options={kindOptions} onChange={setKind} />

        <div className={field}>
          <label className={fieldLabel} htmlFor="debt-counterpart">
            <span>{kind === "A_RECEBER" ? "Quem te deve" : "A quem você deve"}</span>
          </label>
          <div className={inputWrap}>
            <input
              className={input}
              id="debt-counterpart"
              placeholder="Ex.: João (empréstimo)"
              value={counterpart}
              onChange={(e) => setCounterpart(e.target.value)}
              required
              maxLength={60}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <CurrencyInput id="debt-amount" label="Valor" value={amount} onValueChange={setAmount} min={0.01} required />
          <div className={field}>
            <label className={fieldLabel} htmlFor="debt-due">
              <span>Vencimento (opcional)</span>
            </label>
            <div className={inputWrap}>
              <input
                className={input}
                id="debt-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className={field}>
          <label className={fieldLabel} htmlFor="debt-desc">
            <span>Observação (opcional)</span>
          </label>
          <div className={inputWrap}>
            <input
              className={input}
              id="debt-desc"
              placeholder="Detalhes da dívida"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={120}
            />
          </div>
        </div>

        {error && (
          <div
            className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] leading-[1.45] font-semibold text-neg"
            role="alert"
          >
            {error}
          </div>
        )}

        <div className="mt-1.5 flex items-center gap-2.25">
          {debt && (
            <button type="button" className={`${btn} text-neg`} onClick={handleDelete} disabled={pending}>
              Excluir
            </button>
          )}
          <div className="flex-1" />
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
            {debt ? "Salvar" : "Adicionar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
