"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { TagInput } from "@/components/tags/TagInput";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { setEntryTags } from "@/lib/actions/tags";
import type { TagRef } from "@/lib/tag-math";
import { btn, btnAccent } from "@/lib/ui";

interface EntryTagsModalProps {
  source: "tx" | "card";
  entryId: string;
  description: string;
  tags: TagRef[];
  value: TagRef[];
  onClose: () => void;
  onSaved?: () => void;
}

export function EntryTagsModal({ source, entryId, description, tags, value, onClose, onSaved }: EntryTagsModalProps) {
  const t = useTranslations("tags");
  const tc = useTranslations("common");
  const router = useRouter();
  const toast = useToast();
  const [tagIds, setTagIds] = useState(value.map((tag) => tag.id));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const known = [...tags, ...value.filter((tag) => !tags.some((item) => item.id === tag.id))];

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await setEntryTags(source, entryId, tagIds);
      toast(t("toast.saved"));
      onClose();
      onSaved?.();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("errors.saveFailed"));
      setPending(false);
    }
  };

  return (
    <Modal title={t("entry.title")} description={description} onClose={onClose} busy={pending}>
      <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <TagInput id="entry-tags" tags={known} value={tagIds} onChange={setTagIds} disabled={pending} />
        {error && (
          <div className="rounded-field bg-neg-soft px-3 py-2.5 text-[13px] text-neg" role="alert">
            {error}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {tc("actions.cancel")}
          </button>
          <button type="submit" className={`${btnAccent} disabled:cursor-wait disabled:opacity-65`} disabled={pending}>
            {pending ? (
              <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : (
              <Icon name="check" size={15} />
            )}
            {pending ? tc("actions.saving") : t("entry.save")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
