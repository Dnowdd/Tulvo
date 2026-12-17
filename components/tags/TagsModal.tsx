"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/ui/ToastProvider";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { createTag, deleteTag, updateTag } from "@/lib/actions/tags";
import { COLOR_CHOICES, hueColor } from "@/lib/colors";
import { TAG_NAME_MAX } from "@/lib/tag-math";
import type { TagOption } from "@/lib/tags";
import { btn, btnAccent, field, fieldLabel, iconBtn, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-sm font-medium text-text outline-none placeholder:text-faint";

interface TagsModalProps {
  tags: TagOption[];
  onClose: () => void;
}

export function TagsModal({ tags, onClose }: TagsModalProps) {
  const t = useTranslations("tags");
  const tColors = useTranslations("categories.colors");
  const tc = useTranslations("common");
  const router = useRouter();
  const toast = useToast();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [hue, setHue] = useState<number>(COLOR_CHOICES[0].hue);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState<TagOption | null>(null);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const inFlight = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const visibleTags = tags.filter((tag) => !deletedIds.includes(tag.id));

  const reset = () => {
    setEditingId(null);
    setName("");
    setHue(COLOR_CHOICES[0].hue);
    setError(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setPending(true);
    try {
      await (editingId ? updateTag(editingId, { name, hue }) : createTag({ name, hue }));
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

  const startEdit = (tag: TagOption) => {
    setEditingId(tag.id);
    setName(tag.name);
    setHue(tag.hue);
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
            <span className="text-sm font-semibold text-text">
              {editingId ? t("form.editTitle") : t("form.newTitle")}
            </span>
            <div className={field}>
              <label className={fieldLabel} htmlFor="tag-name">
                {t("form.nameLabel")}
              </label>
              <div className={inputWrap}>
                <Icon name="tag" size={17} />
                <input
                  ref={nameRef}
                  className={input}
                  id="tag-name"
                  placeholder={t("form.namePlaceholder")}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  maxLength={TAG_NAME_MAX + 8}
                />
              </div>
            </div>
            <div className={field}>
              <span className={fieldLabel}>{t("form.colorLabel")}</span>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("form.colorGroup")}>
                {COLOR_CHOICES.map((color) => (
                  <button
                    key={color.hue}
                    type="button"
                    className={`flex size-8 cursor-pointer items-center justify-center rounded-full border-4 border-surface-2 text-white transition hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${hue === color.hue ? "ring-2 ring-accent" : ""}`}
                    style={{ backgroundColor: hueColor(color.hue) }}
                    onClick={() => setHue(color.hue)}
                    aria-label={tColors(color.key)}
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
          <span>{visibleTags.length}</span>
        </div>
        <div className="mt-2 max-h-72 overflow-y-auto">
          {visibleTags.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
              <p className="text-sm font-semibold text-text">{t("list.empty.title")}</p>
              <p className="mt-1 text-xs text-muted">{t("list.empty.description")}</p>
            </div>
          ) : (
            visibleTags.map((tag) => (
              <div className="flex items-center gap-3 border-b border-border py-3 last:border-0" key={tag.id}>
                <span
                  className="flex size-9 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    color: hueColor(tag.hue),
                    background: `color-mix(in srgb, ${hueColor(tag.hue)} 12%, transparent)`,
                  }}
                >
                  <Icon name="tag" size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-text">{tag.name}</p>
                  <p className="mt-0.5 text-xs text-faint">{t("list.uses", { count: tag.uses })}</p>
                </div>
                {tag.uses > 0 && (
                  <Link
                    href={`/extrato?tag=${encodeURIComponent(tag.id)}&cartao=1`}
                    prefetch={false}
                    className={`${iconBtn} size-9`}
                    onClick={onClose}
                    title={t("list.viewAria", { name: tag.name })}
                    aria-label={t("list.viewAria", { name: tag.name })}
                  >
                    <Icon name="list" size={15} />
                  </Link>
                )}
                <button
                  type="button"
                  className={`${iconBtn} size-9 disabled:opacity-50`}
                  disabled={pending}
                  onClick={() => startEdit(tag)}
                  title={t("list.editAria", { name: tag.name })}
                  aria-label={t("list.editAria", { name: tag.name })}
                >
                  <Icon name="edit" size={15} />
                </button>
                <button
                  type="button"
                  className={`${iconBtn} size-9 hover:border-neg/30 hover:bg-neg-soft hover:text-neg disabled:opacity-50`}
                  disabled={pending}
                  onClick={() => setDeleting(tag)}
                  title={t("list.deleteAria", { name: tag.name })}
                  aria-label={t("list.deleteAria", { name: tag.name })}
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
            await deleteTag(deleting.id);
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
