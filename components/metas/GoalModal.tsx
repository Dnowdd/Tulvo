"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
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
    if (!window.confirm(`Excluir a meta "${goal.name}"? Essa ação não pode ser desfeita.`)) return;
    run(() => deleteGoal(goal.id));
  };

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
          <div className={field}>
            <label className={fieldLabel} htmlFor="goal-target"><span>Objetivo</span></label>
            <div className={inputWrap}>
              <span className="text-sm font-semibold text-faint">R$</span>
              <input className={`${input} tabular-nums`} id="goal-target" type="number" step="0.01" min="0.01" placeholder="0,00" value={target} onChange={(e) => setTarget(e.target.value)} required />
            </div>
          </div>
          <div className={field}>
            <label className={fieldLabel} htmlFor="goal-monthly"><span>Aporte mensal</span></label>
            <div className={inputWrap}>
              <span className="text-sm font-semibold text-faint">R$</span>
              <input className={`${input} tabular-nums`} id="goal-monthly" type="number" step="0.01" min="0" placeholder="0,00" value={monthly} onChange={(e) => setMonthly(e.target.value)} />
            </div>
          </div>
        </div>

        {cofrinhos.length > 0 && (
          <div className={field}>
            <label className={fieldLabel} htmlFor="goal-cofrinho"><span>Vincular a um cofrinho (opcional)</span></label>
            <div className={inputWrap}>
              <select className={`${input} cursor-pointer appearance-none`} id="goal-cofrinho" value={cofrinhoId} onChange={(e) => setCofrinhoId(e.target.value)}>
                <option value="">Acompanhar manualmente</option>
                {cofrinhos.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            {cofrinhoId && <span className="text-[11.5px] text-faint">O guardado vem do saldo do cofrinho.</span>}
          </div>
        )}

        {!goal && !cofrinhoId && (
          <div className={field}>
            <label className={fieldLabel} htmlFor="goal-current"><span>Já guardado (opcional)</span></label>
            <div className={inputWrap}>
              <span className="text-sm font-semibold text-faint">R$</span>
              <input className={`${input} tabular-nums`} id="goal-current" type="number" step="0.01" min="0" placeholder="0,00" value={current} onChange={(e) => setCurrent(e.target.value)} />
            </div>
          </div>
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
