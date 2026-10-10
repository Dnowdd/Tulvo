"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { Money } from "@/components/ui/Money";
import { useToast } from "@/components/ui/ToastProvider";
import { deleteCofrinhoMovement, updateCofrinhoMovement } from "@/lib/actions/cofrinhos";
import { COFRINHO_MOVEMENT_LABELS, cofrinhoMovementDelta, type CofrinhoMovementDTO } from "@/lib/cofrinho-types";
import { btn, btnAccent } from "@/lib/ui";

interface CofrinhoMovementEditModalProps {
  movement: CofrinhoMovementDTO;
  cofrinhoName: string;
  onClose: () => void;
}

export function CofrinhoMovementEditModal({ movement, cofrinhoName, onClose }: CofrinhoMovementEditModalProps) {
  const router = useRouter();
  const toast = useToast();
  const inFlight = useRef(false);
  const [amount, setAmount] = useState(String(movement.amount));
  const [date, setDate] = useState(movement.date);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isAdjustment = movement.kind === "AJUSTE";

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current || isAdjustment) return;
    setError(null);
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError("Informe um valor maior que zero.");
      return;
    }
    inFlight.current = true;
    setPending(true);
    try {
      await updateCofrinhoMovement(movement.id, value, date);
      toast("Movimento atualizado.");
      router.refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Algo deu errado. Tente novamente.");
      setPending(false);
      inFlight.current = false;
    }
  };

  if (confirmDelete)
    return (
      <ConfirmDialog
        title="Excluir movimento?"
        description={
          <>
            {COFRINHO_MOVEMENT_LABELS[movement.kind]} de <Money value={Math.abs(movement.amount)} size={14} /> será
            removido do extrato de {cofrinhoName}. O saldo do cofrinho será recalculado.
            {movement.accountName && <> A transferência em {movement.accountName} também será desfeita.</>}
          </>
        }
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await deleteCofrinhoMovement(movement.id);
          toast("Movimento excluído.");
          router.refresh();
          onClose();
        }}
      />
    );

  return (
    <Modal
      title={isAdjustment ? "Detalhes do ajuste" : "Editar movimento"}
      description={`${COFRINHO_MOVEMENT_LABELS[movement.kind]} · ${cofrinhoName}`}
      onClose={onClose}
      busy={pending}
    >
      <form className="flex flex-col gap-3 [&_div.h-11\.5]:h-10" onSubmit={handleSubmit}>
        {isAdjustment ? (
          <>
            <div className="space-y-3 rounded-xl bg-surface-2 p-3 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-muted">Data do ajuste</span>
                <span className="text-text">
                  {movement.dayLabel} {movement.date.slice(0, 4)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted">Diferença registrada</span>
                <Money
                  value={cofrinhoMovementDelta(movement.kind, movement.amount)}
                  size={15}
                  color={movement.amount >= 0 ? "var(--pos)" : "var(--neg)"}
                />
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted">Saldo após ajuste</span>
                <Money value={movement.balanceAfter} size={15} />
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted">
              Para atualizar o valor atual da reserva, use “Ajustar saldo” no cofrinho. Você também pode excluir este
              ajuste para desfazer a diferença registrada.
            </p>
          </>
        ) : (
          <fieldset disabled={pending} className="flex min-w-0 flex-col gap-3 disabled:opacity-70">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <CurrencyInput
                id="mov-amount"
                label="Valor"
                value={amount}
                onValueChange={setAmount}
                min={0.01}
                required
              />
              <div className="flex flex-col gap-2">
                <label className="text-[13px] font-semibold text-muted" htmlFor="mov-date">
                  Data
                </label>
                <input
                  className="h-10 min-w-0 rounded-field border border-border bg-surface-2 px-3 text-sm text-text outline-none focus:border-accent"
                  id="mov-date"
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                  required
                />
              </div>
            </div>
            {movement.accountName ? (
              <p className="text-xs text-muted">
                {movement.kind === "GUARDAR" ? "Debitado de" : "Creditado em"}:{" "}
                <span className="font-medium text-text">{movement.accountName}</span>
              </p>
            ) : (
              <p className="text-xs text-faint">Este rendimento altera apenas o saldo do cofrinho.</p>
            )}
          </fieldset>
        )}
        {error && (
          <div className="rounded-lg bg-neg-soft p-3 text-xs text-neg" role="alert">
            {error}
          </div>
        )}
        <div className="mt-1 flex items-center gap-2">
          <button
            type="button"
            className="mr-auto cursor-pointer text-xs font-medium text-neg hover:underline disabled:opacity-50"
            onClick={() => setConfirmDelete(true)}
            disabled={pending}
          >
            Excluir
          </button>
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {isAdjustment ? "Fechar" : "Cancelar"}
          </button>
          {!isAdjustment && (
            <button type="submit" className={`${btnAccent} disabled:opacity-60`} disabled={pending}>
              {pending ? "Salvando…" : "Salvar"}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
