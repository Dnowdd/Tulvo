"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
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
  { hue: 158, key: "green" },
  { hue: 256, key: "violet" },
  { hue: 28, key: "orange" },
  { hue: 218, key: "blue" },
  { hue: 280, key: "purple" },
  { hue: 340, key: "pink" },
  { hue: 200, key: "cyan" },
  { hue: 80, key: "lime" },
  { hue: 12, key: "coral" },
] as const;

interface CategoriesModalProps {
  categories: CategoryOption[];
  onClose: () => void;
}

export function CategoriesModal({ categories, onClose }: CategoriesModalProps) {
  const t = useTranslations("categories");
  const tc = useTranslations("common");
  const router = useRouter();
  const toast = useToast();
  const kindOptions = [
    { value: "DESPESA", label: t("kinds.expense") },
    { value: "RECEITA", label: t("kinds.income") },
  ] as const;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<CategoryKind>("DESPESA");
  const [hue, setHue] = useState<number>(CATEGORY_COLORS[0].hue);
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
      toast(editingId ? t("toast.updated") : t("toast.added"));
      reset();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("errors.saveFailed"));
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
        title={t("modal.title")}
        description={t("modal.description")}
        onClose={onClose}
        busy={pending || Boolean(deleting)}
        wide
      >
        <form onSubmit={handleSubmit} className="rounded-xl border border-border bg-surface-2 p-4">
          <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4 disabled:opacity-60">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-semibold text-text">
                {editingId ? t("form.editTitle") : t("form.newTitle")}
              </span>
              <Segmented value={kind} options={kindOptions} onChange={setKind} />
            </div>
            <div className={field}>
              <label className={fieldLabel} htmlFor="cat-name">
                {t("form.nameLabel")}
              </label>
              <div className={inputWrap}>
                <Icon name="tag" size={17} />
                <input
                  ref={nameRef}
                  className={input}
                  id="cat-name"
                  placeholder={t("form.namePlaceholder")}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  maxLength={40}
                />
              </div>
            </div>
            <div className={field}>
              <span className={fieldLabel}>{t("form.colorLabel")}</span>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("form.colorGroup")}>
                {CATEGORY_COLORS.map((color) => (
                  <button
                    key={color.hue}
                    type="button"
                    className={`flex size-8 cursor-pointer items-center justify-center rounded-full border-4 border-surface-2 text-white transition hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${hue === color.hue ? "ring-2 ring-accent" : ""}`}
                    style={{ backgroundColor: hueColor(color.hue) }}
                    onClick={() => setHue(color.hue)}
                    aria-label={t(`colors.${color.key}`)}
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
                  {t("form.cancelEdit")}
                </button>
              )}
              <button type="submit" className={btnAccent}>
                {pending ? (
                  <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                ) : (
                  <Icon name={editingId ? "check" : "plus"} size={16} />
                )}
                {pending ? tc("actions.saving") : editingId ? tc("actions.saveChanges") : t("form.add")}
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
          <span>{t("list.title")}</span>
          <span>{visibleCategories.length}</span>
        </div>
        <div className="mt-2 max-h-72 overflow-y-auto">
          {visibleCategories.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
              <p className="text-sm font-semibold text-text">{t("list.empty.title")}</p>
              <p className="mt-1 text-xs text-muted">{t("list.empty.description")}</p>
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
                  <p className="mt-0.5 text-xs text-faint">
                    {category.kind === "RECEITA" ? t("kinds.income") : t("kinds.expense")}
                  </p>
                </div>
                <button
                  type="button"
                  className={`${iconBtn} size-9 disabled:opacity-50`}
                  disabled={pending}
                  onClick={() => startEdit(category)}
                  title={t("list.editAria", { name: category.name })}
                  aria-label={t("list.editAria", { name: category.name })}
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
                  title={t("list.deleteAria", { name: category.name })}
                  aria-label={t("list.deleteAria", { name: category.name })}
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
          title={t("delete.title")}
          description={t.rich("delete.description", {
            name: deleting.name,
            strong: (chunks) => <strong className="text-text">{chunks}</strong>,
          })}
          confirmLabel={t("delete.confirm")}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteCategory(deleting.id);
            setDeletedIds((ids) => [...ids, deleting.id]);
            if (editingId === deleting.id) reset();
            toast(t("toast.deleted"));
            router.refresh();
          }}
        />
      )}
    </>
  );
}
