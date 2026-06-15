"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Segmented } from "@/components/ui/Segmented";
import { createCategory, deleteCategory, updateCategory } from "@/lib/actions/categories";
import { hueColor } from "@/lib/colors";
import { CategoryKind } from "@/lib/generated/prisma/enums";
import type { CategoryOption } from "@/lib/transactions";
import { btn, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

const CATEGORY_HUES = [158, 256, 28, 218, 280, 340, 200, 80, 12];

const kindOptions = [
  { value: "DESPESA", label: "Despesa" },
  { value: "RECEITA", label: "Receita" },
] as const;

interface CategoriesModalProps {
  categories: CategoryOption[];
  onClose: () => void;
}

export function CategoriesModal({ categories, onClose }: CategoriesModalProps) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<CategoryKind>("DESPESA");
  const [hue, setHue] = useState(CATEGORY_HUES[0]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const reset = () => {
    setEditingId(null);
    setName("");
    setKind("DESPESA");
    setHue(CATEGORY_HUES[0]);
  };

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    setPending(true);
    try {
      await action();
      router.refresh();
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo deu errado. Tente novamente.");
    } finally {
      setPending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const data = { name, kind, hue };
    run(() => (editingId ? updateCategory(editingId, data) : createCategory(data)));
  };

  const startEdit = (category: CategoryOption) => {
    setEditingId(category.id);
    setName(category.name);
    setKind(category.kind);
    setHue(category.hue);
  };

  const handleDelete = (category: CategoryOption) => {
    if (pending) return;
    if (!window.confirm(`Excluir a categoria "${category.name}"? Os lançamentos ficam sem categoria.`)) return;
    run(() => deleteCategory(category.id));
  };

  return (
    <Modal title="Gerenciar categorias" onClose={onClose}>
      <form className="flex flex-col gap-3.5" onSubmit={handleSubmit}>
        <div className="flex items-end gap-2.5">
          <div className={`${field} flex-1`}>
            <label className={fieldLabel} htmlFor="cat-name"><span>{editingId ? "Editar categoria" : "Nova categoria"}</span></label>
            <div className={inputWrap}>
              <input className={input} id="cat-name" placeholder="Ex.: Educação" value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} />
            </div>
          </div>
          <Segmented value={kind} options={kindOptions} onChange={setKind} />
        </div>

        <div className="flex items-center gap-2.5">
          {CATEGORY_HUES.map((option) => (
            <button
              key={option}
              type="button"
              className={`size-6.5 cursor-pointer rounded-full transition hover:scale-110 ${hue === option ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : ""}`}
              style={{ background: hueColor(option) }}
              onClick={() => setHue(option)}
              title={`Cor ${option}`}
            />
          ))}
          <div className="flex-1" />
          {editingId && (
            <button type="button" className={btn} onClick={reset} disabled={pending}>
              Cancelar
            </button>
          )}
          <button
            type="submit"
            className="flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:brightness-[1.07] active:scale-[0.97] disabled:cursor-default disabled:opacity-65"
            disabled={pending}
          >
            {pending && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
            {editingId ? "Salvar" : "Adicionar"}
          </button>
        </div>

        {error && (
          <div className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] leading-[1.45] font-semibold text-neg" role="alert">
            {error}
          </div>
        )}
      </form>

      <div className="mt-4 max-h-72 overflow-y-auto border-t border-border pt-2">
        {categories.length === 0 ? (
          <div className="py-6 text-center text-[13px] text-faint">Nenhuma categoria ainda.</div>
        ) : (
          categories.map((category) => (
            <div className="group -mx-1 flex items-center gap-2.75 rounded-lg px-2.5 py-2 transition-colors hover:bg-surface-hover" key={category.id}>
              <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: hueColor(category.hue) }} />
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-text">{category.name}</span>
              <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[10px] font-bold tracking-[0.03em] text-faint uppercase">
                {category.kind === "RECEITA" ? "Receita" : "Despesa"}
              </span>
              <button className="cursor-pointer p-1 text-faint opacity-0 transition group-hover:opacity-100 hover:text-text" onClick={() => startEdit(category)} title="Editar">
                <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M13.5 4.5l2 2L7 15l-3 1 1-3 8.5-8.5zM12 6l2 2" />
                </svg>
              </button>
              <button className="cursor-pointer p-1 text-faint opacity-0 transition group-hover:opacity-100 hover:text-neg" onClick={() => handleDelete(category)} title="Excluir">
                <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3.5 5.5h13M8 5V3.5h4V5M5.5 5.5l.8 11a1.5 1.5 0 001.5 1.4h4.4a1.5 1.5 0 001.5-1.4l.8-11" />
                </svg>
              </button>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
