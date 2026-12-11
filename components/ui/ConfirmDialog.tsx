"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { btn } from "@/lib/ui";

interface ConfirmDialogProps {
  title: string;
  description: ReactNode;
  onConfirm: () => Promise<void>;
  onClose: () => void;
  confirmLabel?: string;
}

export function ConfirmDialog({ title, description, onConfirm, onClose, confirmLabel }: ConfirmDialogProps) {
  const t = useTranslations("common");
  const descriptionId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const confirm = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("confirm.deleteFailed"));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose} busy={pending} role="alertdialog" ariaDescribedBy={descriptionId}>
      <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-neg-soft text-neg">
        <Icon name="trash" size={21} />
      </div>
      <div id={descriptionId}>
        <div className="text-sm leading-relaxed text-muted">{description}</div>
        <p className="mt-3 text-xs text-faint">{t("confirm.irreversible")}</p>
      </div>
      {error && (
        <p className="mt-4 rounded-field bg-neg-soft p-3 text-sm text-neg" role="alert">
          {error}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2 border-t border-border pt-4">
        <button
          data-autofocus
          type="button"
          className={`${btn} disabled:opacity-50`}
          disabled={pending}
          onClick={onClose}
        >
          {t("actions.cancel")}
        </button>
        <button
          type="button"
          className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full bg-neg px-4 text-[13.5px] font-semibold text-white transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
          disabled={pending}
          onClick={confirm}
        >
          {pending ? (
            <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
          ) : (
            <Icon name="trash" size={15} />
          )}
          {pending ? t("actions.deleting") : (confirmLabel ?? t("actions.delete"))}
        </button>
      </div>
    </Modal>
  );
}
