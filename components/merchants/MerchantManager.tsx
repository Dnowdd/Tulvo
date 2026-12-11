"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { MerchantLogo } from "@/components/merchants/MerchantLogo";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { createMerchant, deleteMerchant, updateMerchant } from "@/lib/actions/merchants";
import { resizeLogo } from "@/lib/merchants/resize-image";
import type { MerchantDTO } from "@/lib/merchants/types";
import { btn, btnAccent, field, fieldLabel, iconBtn, inputWrap } from "@/lib/ui";

type Editing = { mode: "new" } | { mode: "edit"; merchant: MerchantDTO } | null;

export function MerchantManager({ merchants }: { merchants: MerchantDTO[] }) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState<Editing>(null);
  const [removing, setRemoving] = useState<MerchantDTO | null>(null);

  return (
    <div className="flex flex-col gap-3">
      {merchants.length === 0 ? (
        <p className="text-sm leading-relaxed text-muted">
          Você ainda não cadastrou empresas. O catálogo já traz as mais comuns; cadastre as que faltarem para ver o logo
          nos lançamentos.
        </p>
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
                  aria-label={`Editar ${merchant.name}`}
                  onClick={() => setEditing({ mode: "edit", merchant })}
                >
                  <Icon name="edit" size={14} />
                </button>
                <button
                  type="button"
                  className={`${iconBtn} size-8.5 hover:text-neg`}
                  aria-label={`Excluir ${merchant.name}`}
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
        Nova empresa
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
          title={`Excluir ${removing.name}?`}
          description="Os lançamentos e assinaturas ligados a ela continuam salvos, só perdem o logo."
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await deleteMerchant(removing.id);
            toast("Empresa excluída.");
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
      setError(e instanceof Error ? e.message : "Não foi possível ler a imagem.");
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      if (merchant) {
        await updateMerchant(merchant.id, { name, image: image === undefined ? undefined : (image ?? "") });
        onSaved("Empresa atualizada.");
      } else {
        await createMerchant({ name, image: image ?? null });
        onSaved("Empresa cadastrada.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.");
      setPending(false);
    }
  };

  return (
    <Modal title={merchant ? "Editar empresa" : "Nova empresa"} onClose={onClose} busy={pending}>
      <form className="flex flex-col gap-4" onSubmit={save}>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="group relative flex size-20 flex-none cursor-pointer items-center justify-center overflow-hidden rounded-full bg-surface-2 ring-1 ring-border transition hover:ring-accent"
            aria-label="Escolher imagem"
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
              Trocar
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
            <span>PNG, JPG ou WebP. A imagem é recortada em círculo.</span>
            {preview && (
              <button
                type="button"
                className="w-fit font-semibold text-text hover:underline"
                onClick={() => setImage(null)}
              >
                Remover imagem
              </button>
            )}
          </div>
        </div>
        <div className={field}>
          <label className={fieldLabel} htmlFor="merchant-name">
            Nome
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
            Cancelar
          </button>
          <button type="submit" className={btnAccent} disabled={pending || !name.trim()}>
            {pending ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
