"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { createGoal, deleteGoal, updateGoal } from "@/lib/actions/goals";
import type { GoalDTO } from "@/lib/goals";
import { btn, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

interface GoalModalProps {
  goal: GoalDTO | null;
  cofrinhos: { id: string; name: string }[];
  onClose: () => void;
}

export function GoalModal({ goal, cofrinhos, onClose }: GoalModalProps) {
  const router = useRouter();
  const [name, setName] = useState(goal?.name ?? "");
  const [target, setTarget] = useState(goal ? String(goal.target) : "");
  const [monthly, setMonthly] = useState(goal ? String(goal.monthly) : "");
  const [current, setCurrent] = useState("");
  const [cofrinhoId, setCofrinhoId] = useState(goal?.cofrinhoId ?? "");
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
    const targetVal = Number(target.replace(",", ".")) || 0;
    const monthlyVal = Number(monthly.replace(",", ".")) || 0;
    const linked = cofrinhoId || null;
    if (goal) {
      run(() => updateGoal(goal.id, { name, target: targetVal, monthly: monthlyVal, cofrinhoId: linked }));
    } else {
      const currentVal = Number(current.replace(",", ".")) || 0;
      run(() => createGoal({ name, target: targetVal, monthly: monthlyVal, current: currentVal, cofrinhoId: linked }));
    }
  };

  const handleDelete = () => {
    if (!goal || pending) return;
    setConfirmDelete(true);
  };

  const cofrinhoOptions = cofrinhos.map((c) => ({ value: c.id, label: c.name }));

  if (confirmDelete && goal) {
    return (
      <ConfirmDialog
        title="Excluir meta?"
        description={<>A meta “{goal.name}” será excluída.</>}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await deleteGoal(goal.id);
          router.refresh();
          onClose();
        }}
      />
    );
  }

  return (
    <Modal title={goal ? "Editar meta" : "Nova meta"} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className={field}>
          <label className={fieldLabel} htmlFor="goal-name"><span>Nome da meta</span></label>
          <div className={inputWrap}>
            <input className={input} id="goal-name" placeholder="Viagem Europa" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <CurrencyInput id="goal-target" label="Objetivo" value={target} onValueChange={setTarget} min={0.01} required />
          <CurrencyInput id="goal-monthly" label="Aporte mensal" value={monthly} onValueChange={setMonthly} />
        </div>

        {cofrinhos.length > 0 && (
          <FieldSelect
            id="goal-cofrinho"
            label="Vincular a um cofrinho (opcional)"
            value={cofrinhoId}
            options={cofrinhoOptions}
            onChange={setCofrinhoId}
            emptyLabel="Acompanhar manualmente"
            hint={cofrinhoId && <span className="text-[11.5px] text-faint">O guardado vem do saldo do cofrinho.</span>}
          />
        )}

        {!goal && !cofrinhoId && (
          <CurrencyInput id="goal-current" label="Já guardado (opcional)" value={current} onValueChange={setCurrent} />
        )}

        {error && (
          <div className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] leading-[1.45] font-semibold text-neg" role="alert">
            {error}
          </div>
        )}

        <div className="mt-1.5 flex items-center gap-2.25">
          {goal && (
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
            {pending && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
            {goal ? "Salvar" : "Criar meta"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
