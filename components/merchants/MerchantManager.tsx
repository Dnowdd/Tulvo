"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AnimatePresence, motion } from "motion/react";
import { MerchantLogo } from "@/components/merchants/MerchantLogo";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { createMerchant, deleteMerchant, updateMerchant } from "@/lib/actions/merchants";
import { LogoError, resizeLogo } from "@/lib/merchants/resize-image";
import type { MerchantDTO } from "@/lib/merchants/types";
import { btn, btnAccent, field, fieldLabel, iconBtn, inputWrap } from "@/lib/ui";

type Editing = { mode: "new" } | { mode: "edit"; merchant: MerchantDTO } | null;

export function MerchantManager({ merchants }: { merchants: MerchantDTO[] }) {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations("merchants.manager");
  const [editing, setEditing] = useState<Editing>(null);
  const [removing, setRemoving] = useState<MerchantDTO | null>(null);

  return (
    <div className="flex flex-col gap-3">
      {merchants.length === 0 ? (
        <p className="text-sm leading-relaxed text-muted">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          <AnimatePresence initial={false}>
            {merchants.map((merchant) => (
              <motion.li
                key={merchant.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                className="flex items-center gap-3 rounded-[16px] px-2 py-1.5 hover:bg-surface-2"
              >
                <MerchantLogo merchant={merchant} size={34} />
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-text">{merchant.name}</span>
                <button
                  type="button"
                  className={`${iconBtn} size-8.5`}
                  aria-label={t("edit", { name: merchant.name })}
                  onClick={() => setEditing({ mode: "edit", merchant })}
                >
                  <Icon name="edit" size={14} />
                </button>
                <button
                  type="button"
                  className={`${iconBtn} size-8.5 hover:text-neg`}
                  aria-label={t("delete", { name: merchant.name })}
                  onClick={() => setRemoving(merchant)}
                >
                  <Icon name="trash" size={14} />
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      <button type="button" className={`${btn} w-fit`} onClick={() => setEditing({ mode: "new" })}>
        <Icon name="plus" size={15} sw={2} />
        {t("add")}
      </button>

      {editing && (
        <MerchantModal
          merchant={editing.mode === "edit" ? editing.merchant : null}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            toast(message);
            setEditing(null);
            router.refresh();
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t("deleteTitle", { name: removing.name })}
          description={t("deleteDescription")}
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await deleteMerchant(removing.id);
            toast(t("deleted"));
            setRemoving(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function MerchantModal({
  merchant,
  onClose,
  onSaved,
}: {
  merchant: MerchantDTO | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const t = useTranslations("merchants");
  const tCommon = useTranslations("common");
  const [name, setName] = useState(merchant?.name ?? "");
  const [image, setImage] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const preview = image === undefined ? (merchant?.imageUrl ?? null) : image;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      setImage(await resizeLogo(file));
    } catch (e) {
      setError(e instanceof LogoError ? t(`errors.${e.code}`) : t("errors.unreadable"));
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      if (merchant) {
        await updateMerchant(merchant.id, { name, image: image === undefined ? undefined : (image ?? "") });
        onSaved(t("manager.updated"));
      } else {
        await createMerchant({ name, image: image ?? null });
        onSaved(t("manager.created"));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("errors.save"));
      setPending(false);
    }
  };

  return (
    <Modal title={merchant ? t("manager.editTitle") : t("manager.newTitle")} onClose={onClose} busy={pending}>
      <form className="flex flex-col gap-4" onSubmit={save}>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="group relative flex size-20 flex-none cursor-pointer items-center justify-center overflow-hidden rounded-full bg-surface-2 ring-1 ring-border transition hover:ring-accent"
            aria-label={t("select.chooseImage")}
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="size-full object-cover" />
            ) : (
              <MerchantLogo
                merchant={{ name: name || "?", color: merchant?.color ?? null, iconPath: null, imageUrl: null }}
                size={80}
              />
            )}
            <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-[12px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
              {t("manager.swap")}
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => pick(e.target.files?.[0])}
          />
          <div className="flex flex-col gap-1.5 text-[13px] text-muted">
            <span>{t("manager.imageHint")}</span>
            {preview && (
              <button
                type="button"
                className="w-fit font-semibold text-text hover:underline"
                onClick={() => setImage(null)}
              >
                {t("manager.removeImage")}
              </button>
            )}
          </div>
        </div>
        <div className={field}>
          <label className={fieldLabel} htmlFor="merchant-name">
            {t("manager.name")}
          </label>
          <div className={inputWrap}>
            <input
              id="merchant-name"
              data-autofocus
              value={name}
              maxLength={60}
              required
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-transparent text-[14.5px] font-medium text-text outline-none"
            />
          </div>
        </div>
        {error && (
          <p role="alert" className="rounded-field bg-neg-soft px-3 py-2.5 text-[13px] text-neg">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {tCommon("actions.cancel")}
          </button>
          <button type="submit" className={btnAccent} disabled={pending || !name.trim()}>
            {pending ? tCommon("actions.saving") : tCommon("actions.save")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
