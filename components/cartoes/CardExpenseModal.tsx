"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { createCardExpense } from "@/lib/actions/cards";
import { todayIso } from "@/lib/dates";
import type { CategoryOption } from "@/lib/transactions";
import { btn, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

interface CardExpenseModalProps {
  cardId: string;
  cardName: string;
  categories: CategoryOption[];
  onClose: () => void;
}

export function CardExpenseModal({ cardId, cardName, categories, onClose }: CardExpenseModalProps) {
  const router = useRouter();
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIso());
  const [categoryId, setCategoryId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      await createCardExpense({ cardId, categoryId, description, amount: Number(amount.replace(",", ".")), date });
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo deu errado. Tente novamente.");
      setPending(false);
    }
  };

  return (
    <Modal title={`Lançar gasto · ${cardName}`} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className={field}>
          <label className={fieldLabel} htmlFor="exp-desc"><span>Descrição</span></label>
          <div className={inputWrap}>
            <input className={input} id="exp-desc" placeholder="Restaurante, assinatura…" value={description} onChange={(e) => setDescription(e.target.value)} required maxLength={80} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className={field}>
            <label className={fieldLabel} htmlFor="exp-amount"><span>Valor</span></label>
            <div className={inputWrap}>
              <span className="text-sm font-semibold text-faint">R$</span>
              <input className={`${input} tabular-nums`} id="exp-amount" type="number" step="0.01" min="0.01" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </div>
          </div>
          <div className={field}>
            <label className={fieldLabel} htmlFor="exp-date"><span>Data</span></label>
            <div className={inputWrap}>
              <input className={input} id="exp-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
          </div>
        </div>

        <div className={field}>
          <label className={fieldLabel} htmlFor="exp-category"><span>Categoria</span></label>
          <div className={inputWrap}>
            <select className={`${input} cursor-pointer appearance-none`} id="exp-category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Sem categoria</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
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
            Lançar
          </button>
        </div>
      </form>
    </Modal>
  );
}
