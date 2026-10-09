"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { deleteCofrinhoMovement, updateCofrinhoMovement } from "@/lib/actions/cofrinhos";
import type { CofrinhoMovementDTO } from "@/lib/cofrinho-types";
import { btn, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

interface CofrinhoMovementEditModalProps {
  movement: CofrinhoMovementDTO;
  cofrinhoName: string;
  onClose: () => void;
}

export function CofrinhoMovementEditModal({ movement, cofrinhoName, onClose }: CofrinhoMovementEditModalProps) {
  const router = useRouter();
  const [amount, setAmount] = useState(String(movement.amount));
  const [date, setDate] = useState(movement.date);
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
    run(() => updateCofrinhoMovement(movement.id, Number(amount) || 0, date));
  };

  const handleDelete = () => {
    if (pending) return;
    setConfirmDelete(true);
  };

  const title = movement.kind === "GUARDAR" ? "Editar guardado" : "Editar resgate";

  if (confirmDelete) {
    return (
      <ConfirmDialog
        title="Excluir movimento?"
        description={<>Este movimento de {cofrinhoName} será excluído e o saldo do cofrinho será ajustado.</>}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await deleteCofrinhoMovement(movement.id);
          router.refresh();
          onClose();
        }}
      />
    );
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className="rounded-field bg-surface-2 px-3.5 py-2.75 text-[13px] text-muted">
          {cofrinhoName}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <CurrencyInput id="mov-amount" label="Valor" value={amount} onValueChange={setAmount} min={0.01} required />
          <div className={field}>
            <label className={fieldLabel} htmlFor="mov-date"><span>Data</span></label>
            <div className={inputWrap}>
              <input className={input} id="mov-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
          </div>
        </div>

        {movement.accountName && (
          <p className="text-[12.5px] text-faint">
            {movement.kind === "GUARDAR" ? "Debitado de" : "Creditado em"}: <span className="font-medium text-muted">{movement.accountName}</span>
          </p>
        )}

        {error && (
          <div className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] leading-[1.45] font-semibold text-neg" role="alert">
            {error}
          </div>
        )}

        <div className="mt-1.5 flex items-center gap-2.25">
          <button type="button" className={`${btn} text-neg`} onClick={handleDelete} disabled={pending}>
            Excluir
          </button>
          <div className="flex-1" />
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            Cancelar
          </button>
          <button
            type="submit"
            className="flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:brightness-[1.07] active:scale-[0.97] disabled:cursor-default disabled:opacity-65"
            disabled={pending}
          >
            {pending && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
            Salvar
          </button>
        </div>
      </form>
    </Modal>
  );
}
