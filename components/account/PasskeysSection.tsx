"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ErrorBox, Spinner, TextField, dangerSolidBtn } from "@/components/account/AccountParts";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { authClient } from "@/lib/auth-client";
import { btn, btnAccent, iconBtn } from "@/lib/ui";

export type PasskeyDTO = { id: string; name: string | null; createdAt: string | null; backedUp: boolean };

function usePasskeyError() {
  const t = useTranslations("account.passkeys.errors");
  return (error: { code?: string; status?: number }) => {
    if (error.code === "ERROR_CEREMONY_ABORTED" || error.code === "REGISTRATION_CANCELLED") return t("cancelled");
    if (error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return t("duplicate");
    if (error.status === 429) return t("tooMany");
    return t("generic");
  };
}

function NameModal({
  title,
  description,
  submitLabel,
  initial,
  onSubmit,
  onClose,
}: {
  title: string;
  description: string;
  submitLabel: string;
  initial: string;
  onSubmit: (name: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const t = useTranslations("account.passkeys");
  const tCommon = useTranslations("common");
  const [name, setName] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    const failure = await onSubmit(name.trim());
    setPending(false);
    if (failure) return setError(failure);
    onClose();
  };

  return (
    <Modal title={title} description={description} onClose={onClose} busy={pending}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <TextField
          id="passkey-name"
          label={t("name")}
          value={name}
          onChange={setName}
          placeholder={t("namePlaceholder")}
          maxLength={60}
          autoComplete="off"
          autoFocus
        />
        {error && <ErrorBox>{error}</ErrorBox>}
        <div className="mt-1 flex justify-end gap-2.25">
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {tCommon("actions.cancel")}
          </button>
          <button type="submit" className={btnAccent} disabled={pending}>
            {pending && <Spinner />}
            {submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function DeleteModal({ passkey, onClose }: { passkey: PasskeyDTO; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations("account.passkeys");
  const tCommon = useTranslations("common");
  const toError = usePasskeyError();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.passkey.deletePasskey({ id: passkey.id });
    setPending(false);
    if (authError) return setError(toError(authError));
    toast(t("deleted"));
    onClose();
    router.refresh();
  };

  return (
    <Modal
      title={t("delete.title")}
      description={t("delete.description", { name: passkey.name || t("unnamed") })}
      role="alertdialog"
      onClose={onClose}
      busy={pending}
    >
      <div className="flex flex-col gap-4">
        {error && <ErrorBox>{error}</ErrorBox>}
        <div className="flex justify-end gap-2.25">
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {tCommon("actions.cancel")}
          </button>
          <button type="button" className={dangerSolidBtn} onClick={remove} disabled={pending}>
            {pending && <Spinner />}
            {t("delete.submit")}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function PasskeysSection({ passkeys }: { passkeys: PasskeyDTO[] }) {
  const router = useRouter();
  const toast = useToast();
  const locale = useLocale();
  const t = useTranslations("account.passkeys");
  const toError = usePasskeyError();
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<PasskeyDTO | null>(null);
  const [deleting, setDeleting] = useState<PasskeyDTO | null>(null);

  const add = async (name: string) => {
    const { error } = await authClient.passkey.addPasskey(name ? { name } : {});
    if (error) return toError(error);
    toast(t("added"));
    router.refresh();
    return null;
  };

  const rename = (passkey: PasskeyDTO) => async (name: string) => {
    if (!name) return t("nameRequired");
    const { error } = await authClient.passkey.updatePasskey({ id: passkey.id, name });
    if (error) return toError(error);
    toast(t("renamed"));
    router.refresh();
    return null;
  };

  return (
    <div className="flex max-w-xl flex-col gap-4">
      {passkeys.length === 0 ? (
        <p className="text-sm leading-relaxed text-muted">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label={t("listLabel")}>
          {passkeys.map((item) => (
            <li key={item.id} className="flex items-center gap-3 rounded-field bg-surface-2 py-2.5 pr-2 pl-3.5">
              <span className="flex size-9 flex-none items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
                <Icon name="key" size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-semibold text-text">{item.name || t("unnamed")}</div>
                <div className="text-[12.5px] text-muted">
                  {[
                    item.createdAt
                      ? t("added_on", {
                          date: new Date(item.createdAt).toLocaleDateString(locale, {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          }),
                        })
                      : null,
                    item.backedUp ? t("synced") : t("deviceOnly"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
              <button
                type="button"
                className={`${iconBtn} size-9 bg-transparent`}
                aria-label={t("rename.trigger", { name: item.name || t("unnamed") })}
                onClick={() => setRenaming(item)}
              >
                <Icon name="edit" size={16} />
              </button>
              <button
                type="button"
                className={`${iconBtn} size-9 bg-transparent hover:text-neg`}
                aria-label={t("delete.trigger", { name: item.name || t("unnamed") })}
                onClick={() => setDeleting(item)}
              >
                <Icon name="trash" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className={`${btnAccent} w-fit`} onClick={() => setAdding(true)}>
        <Icon name="plus" size={15} sw={2} />
        {t("add.trigger")}
      </button>
      {adding && (
        <NameModal
          title={t("add.title")}
          description={t("add.description")}
          submitLabel={t("add.submit")}
          initial=""
          onSubmit={add}
          onClose={() => setAdding(false)}
        />
      )}
      {renaming && (
        <NameModal
          title={t("rename.title")}
          description={t("rename.description")}
          submitLabel={t("rename.submit")}
          initial={renaming.name ?? ""}
          onSubmit={rename(renaming)}
          onClose={() => setRenaming(null)}
        />
      )}
      {deleting && <DeleteModal passkey={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}
