"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/ToastProvider";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Segmented } from "@/components/ui/Segmented";
import { createCategory, deleteCategory, updateCategory } from "@/lib/actions/categories";
import { hueColor } from "@/lib/colors";
import type { CategoryKind } from "@/lib/generated/prisma/enums";
import type { CategoryOption } from "@/lib/transactions";
import { btn, btnAccent, field, fieldLabel, iconBtn, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-sm font-medium text-text outline-none placeholder:text-faint";
const CATEGORY_COLORS = [
  { hue: 158, name: "Verde" },
  { hue: 256, name: "Violeta" },
  { hue: 28, name: "Laranja" },
  { hue: 218, name: "Azul" },
  { hue: 280, name: "Roxo" },
  { hue: 340, name: "Rosa" },
  { hue: 200, name: "Ciano" },
  { hue: 80, name: "Lima" },
  { hue: 12, name: "Coral" },
];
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
  const toast = useToast();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<CategoryKind>("DESPESA");
  const [hue, setHue] = useState(CATEGORY_COLORS[0].hue);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState<CategoryOption | null>(null);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const inFlight = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const visibleCategories = categories.filter((category) => !deletedIds.includes(category.id));

  const reset = () => {
    setEditingId(null);
    setName("");
    setKind("DESPESA");
    setHue(CATEGORY_COLORS[0].hue);
    setError(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setPending(true);
    try {
      const data = { name, kind, hue };
      await (editingId ? updateCategory(editingId, data) : createCategory(data));
      toast(editingId ? "Categoria atualizada." : "Categoria adicionada.");
      reset();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar a categoria. Tente novamente.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };

  const startEdit = (category: CategoryOption) => {
    setEditingId(category.id);
    setName(category.name);
    setKind(category.kind);
    setHue(category.hue);
    setError(null);
    nameRef.current?.focus();
  };

  return (
    <>
      <Modal
        title="Categorias"
        description="Organize seus lançamentos do seu jeito."
        onClose={onClose}
        busy={pending || Boolean(deleting)}
        wide
      >
        <form onSubmit={handleSubmit} className="rounded-xl border border-border bg-surface-2 p-4">
          <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4 disabled:opacity-60">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-semibold text-text">
                {editingId ? "Editar categoria" : "Nova categoria"}
              </span>
              <Segmented value={kind} options={kindOptions} onChange={setKind} />
            </div>
            <div className={field}>
              <label className={fieldLabel} htmlFor="cat-name">
                Nome da categoria
              </label>
              <div className={inputWrap}>
                <Icon name="tag" size={17} />
                <input
                  ref={nameRef}
                  className={input}
                  id="cat-name"
                  placeholder="Ex.: Alimentação, educação…"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  maxLength={40}
                />
              </div>
            </div>
            <div className={field}>
              <span className={fieldLabel}>Cor de identificação</span>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Cor da categoria">
                {CATEGORY_COLORS.map((color) => (
                  <button
                    key={color.hue}
                    type="button"
                    className={`flex size-8 cursor-pointer items-center justify-center rounded-full border-4 border-surface-2 text-white transition hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${hue === color.hue ? "ring-2 ring-accent" : ""}`}
                    style={{ backgroundColor: hueColor(color.hue) }}
                    onClick={() => setHue(color.hue)}
                    aria-label={color.name}
                    aria-pressed={hue === color.hue}
                  >
                    {hue === color.hue && <Icon name="check" size={14} sw={2.5} />}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              {editingId && (
                <button type="button" className={btn} onClick={reset}>
                  Cancelar edição
                </button>
              )}
              <button type="submit" className={btnAccent}>
                {pending ? (
                  <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                ) : (
                  <Icon name={editingId ? "check" : "plus"} size={16} />
                )}
                {pending ? "Salvando…" : editingId ? "Salvar alterações" : "Adicionar categoria"}
              </button>
            </div>
          </fieldset>
          {error && (
            <p className="mt-3 rounded-field bg-neg-soft p-3 text-sm text-neg" role="alert">
              {error}
            </p>
          )}
        </form>
        <div className="mt-6 flex items-center justify-between text-xs font-semibold text-muted">
          <span>Suas categorias</span>
          <span>{visibleCategories.length}</span>
        </div>
        <div className="mt-2 max-h-72 overflow-y-auto">
          {visibleCategories.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
              <p className="text-sm font-semibold text-text">Tudo pronto para organizar</p>
              <p className="mt-1 text-xs text-muted">Crie sua primeira categoria no formulário acima.</p>
            </div>
          ) : (
            visibleCategories.map((category) => (
              <div className="flex items-center gap-3 border-b border-border py-3 last:border-0" key={category.id}>
                <span
                  className="flex size-9 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    color: hueColor(category.hue),
                    background: `color-mix(in srgb, ${hueColor(category.hue)} 12%, transparent)`,
                  }}
                >
                  <Icon name="tag" size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-text">{category.name}</p>
                  <p className="mt-0.5 text-xs text-faint">{category.kind === "RECEITA" ? "Receita" : "Despesa"}</p>
                </div>
                <button
                  type="button"
                  className={`${iconBtn} size-9 disabled:opacity-50`}
                  disabled={pending}
                  onClick={() => startEdit(category)}
                  title={`Editar categoria ${category.name}`}
                  aria-label={`Editar categoria ${category.name}`}
                >
                  <Icon name="edit" size={15} />
                </button>
                <button
                  type="button"
                  className={`${iconBtn} size-9 hover:border-neg/30 hover:bg-neg-soft hover:text-neg disabled:opacity-50`}
                  disabled={pending}
                  onClick={() => {
                    setDeleting(category);
                  }}
                  title={`Excluir categoria ${category.name}`}
                  aria-label={`Excluir categoria ${category.name}`}
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            ))
          )}
        </div>
      </Modal>
      {deleting && (
        <ConfirmDialog
          title="Excluir categoria?"
          description={
            <>
              A categoria <strong className="text-text">{deleting.name}</strong> será excluída. Os lançamentos e gastos
              de cartão serão mantidos, mas ficarão sem categoria.
            </>
          }
          confirmLabel="Excluir categoria"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteCategory(deleting.id);
            setDeletedIds((ids) => [...ids, deleting.id]);
            if (editingId === deleting.id) reset();
            toast("Categoria excluída. Seus lançamentos foram mantidos.");
            router.refresh();
          }}
        />
      )}
    </>
  );
}
