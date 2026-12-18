"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTranslateAuthError } from "@/components/auth/AuthView";
import { ErrorBox, Spinner, StatusPill, TextField, dangerBtn, dangerSolidBtn } from "@/components/account/AccountParts";
import { QrCode } from "@/components/account/QrCode";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { authClient } from "@/lib/auth-client";
import { backupCodesText, groupSecret, normalizeTotpCode, totpSecretFromUri } from "@/lib/two-factor-setup";
import { btn, btnAccent } from "@/lib/ui";

type AuthErrorShape = { code?: string; message?: string; status?: number };

function useTwoFactorError() {
  const t = useTranslations("account.twoFactor.errors");
  const translateAuthError = useTranslateAuthError();
  return (error: AuthErrorShape) => {
    if (error.code === "INVALID_PASSWORD") return t("wrongPassword");
    if (error.code === "INVALID_CODE") return t("invalidCode");
    return translateAuthError(error);
  };
}

export function BackupCodes({ codes, email }: { codes: string[]; email: string }) {
  const t = useTranslations("account.twoFactor.codes");
  const toast = useToast();
  const text = backupCodesText(codes, t("fileHeader", { email }));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast(t("copied"));
    } catch {
      toast(t("copyFailed"));
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "tulvo-backup-codes.txt";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-3.5">
      <p className="rounded-field bg-warn-soft px-3.25 py-2.75 text-[13px] leading-relaxed font-semibold text-warn">
        {t("warning")}
      </p>
      <ul
        aria-label={t("listLabel")}
        className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-field bg-surface-2 p-4 font-mono text-[14px] font-semibold tracking-wide text-text tabular-nums"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={copy}>
          <Icon name="copy" size={15} />
          {t("copy")}
        </button>
        <button type="button" className={btn} onClick={download}>
          <Icon name="arrow-down" size={15} sw={1.9} />
          {t("download")}
        </button>
      </div>
    </div>
  );
}

type Setup = { totpURI: string; backupCodes: string[] };

function SetupModal({ hasPassword, email, onClose }: { hasPassword: boolean; email: string; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations("account.twoFactor");
  const tCommon = useTranslations("common");
  const toError = useTwoFactorError();
  const [step, setStep] = useState<"password" | "scan" | "codes">("password");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const secret = setup ? totpSecretFromUri(setup.totpURI) : "";

  const start = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    const { data, error: authError } = await authClient.twoFactor.enable(hasPassword ? { password } : {});
    setPending(false);
    if (authError || !data) return setError(toError(authError ?? {}));
    setSetup({ totpURI: data.totpURI, backupCodes: data.backupCodes });
    setStep("scan");
  };

  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    if (pending || code.length !== 6) return;
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.twoFactor.verifyTotp({ code });
    setPending(false);
    if (authError) return setError(toError(authError));
    setStep("codes");
  };

  const finish = () => {
    toast(t("enabled"));
    onClose();
    router.refresh();
  };

  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      toast(t("setup.keyCopied"));
    } catch {
      toast(t("codes.copyFailed"));
    }
  };

  return (
    <Modal
      title={t(`setup.${step}.title`)}
      description={t(`setup.${step}.description`)}
      onClose={step === "codes" ? finish : onClose}
      busy={pending}
    >
      {step === "password" && (
        <form className="flex flex-col gap-4" onSubmit={start}>
          {hasPassword ? (
            <TextField
              id="two-factor-password"
              label={t("password")}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={setPassword}
              maxLength={128}
              autoFocus
            />
          ) : (
            <p className="text-sm leading-relaxed text-muted">{t("setup.password.noPassword")}</p>
          )}
          {error && <ErrorBox>{error}</ErrorBox>}
          <div className="mt-1 flex justify-end gap-2.25">
            <button type="button" className={btn} onClick={onClose} disabled={pending}>
              {tCommon("actions.cancel")}
            </button>
            <button type="submit" className={btnAccent} disabled={pending || (hasPassword && !password)}>
              {pending && <Spinner />}
              {t("setup.password.submit")}
            </button>
          </div>
        </form>
      )}

      {step === "scan" && setup && (
        <form className="flex flex-col gap-4.5" onSubmit={confirm}>
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            <QrCode value={setup.totpURI} label={t("setup.scan.qrLabel")} />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="text-[13px] font-semibold text-muted">{t("setup.scan.manual")}</span>
              <code className="rounded-field bg-surface-2 px-3 py-2.5 font-mono text-[13.5px] font-semibold tracking-wide break-all text-text">
                {groupSecret(secret)}
              </code>
              <button type="button" className={`${btn} w-fit`} onClick={copySecret}>
                <Icon name="copy" size={15} />
                {t("setup.scan.copyKey")}
              </button>
            </div>
          </div>
          <TextField
            id="two-factor-code"
            label={t("setup.scan.code")}
            value={code}
            onChange={(value) => setCode(normalizeTotpCode(value))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456"
            maxLength={6}
            autoFocus
          />
          {error && <ErrorBox>{error}</ErrorBox>}
          <div className="mt-1 flex justify-end gap-2.25">
            <button type="button" className={btn} onClick={onClose} disabled={pending}>
              {tCommon("actions.cancel")}
            </button>
            <button type="submit" className={btnAccent} disabled={pending || code.length !== 6}>
              {pending && <Spinner />}
              {t("setup.scan.submit")}
            </button>
          </div>
        </form>
      )}

      {step === "codes" && setup && (
        <div className="flex flex-col gap-4.5">
          <BackupCodes codes={setup.backupCodes} email={email} />
          <div className="flex justify-end">
            <button type="button" className={btnAccent} onClick={finish}>
              <Icon name="check" size={15} sw={2} />
              {t("setup.codes.done")}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function RegenerateModal({
  hasPassword,
  email,
  onClose,
}: {
  hasPassword: boolean;
  email: string;
  onClose: () => void;
}) {
  const toast = useToast();
  const t = useTranslations("account.twoFactor");
  const tCommon = useTranslations("common");
  const toError = useTwoFactorError();
  const [password, setPassword] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    const { data, error: authError } = await authClient.twoFactor.generateBackupCodes(hasPassword ? { password } : {});
    setPending(false);
    if (authError || !data) return setError(toError(authError ?? {}));
    setCodes(data.backupCodes);
    toast(t("regenerate.done"));
  };

  return (
    <Modal
      title={t("regenerate.title")}
      description={codes ? t("setup.codes.description") : t("regenerate.description")}
      onClose={onClose}
      busy={pending}
    >
      {codes ? (
        <div className="flex flex-col gap-4.5">
          <BackupCodes codes={codes} email={email} />
          <div className="flex justify-end">
            <button type="button" className={btnAccent} onClick={onClose}>
              <Icon name="check" size={15} sw={2} />
              {t("setup.codes.done")}
            </button>
          </div>
        </div>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={submit}>
          {hasPassword && (
            <TextField
              id="regenerate-password"
              label={t("password")}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={setPassword}
              maxLength={128}
              autoFocus
            />
          )}
          {error && <ErrorBox>{error}</ErrorBox>}
          <div className="mt-1 flex justify-end gap-2.25">
            <button type="button" className={btn} onClick={onClose} disabled={pending}>
              {tCommon("actions.cancel")}
            </button>
            <button type="submit" className={btnAccent} disabled={pending || (hasPassword && !password)}>
              {pending && <Spinner />}
              {t("regenerate.submit")}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function DisableModal({ hasPassword, onClose }: { hasPassword: boolean; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations("account.twoFactor");
  const tCommon = useTranslations("common");
  const toError = useTwoFactorError();
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.twoFactor.disable(hasPassword ? { password } : {});
    setPending(false);
    if (authError) return setError(toError(authError));
    toast(t("disabled"));
    onClose();
    router.refresh();
  };

  return (
    <Modal
      title={t("disable.title")}
      description={t("disable.description")}
      role="alertdialog"
      onClose={onClose}
      busy={pending}
    >
      <form className="flex flex-col gap-4" onSubmit={submit}>
        {hasPassword && (
          <TextField
            id="disable-two-factor-password"
            label={t("password")}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
            maxLength={128}
            autoFocus
          />
        )}
        {error && <ErrorBox>{error}</ErrorBox>}
        <div className="mt-1 flex justify-end gap-2.25">
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {tCommon("actions.cancel")}
          </button>
          <button type="submit" className={dangerSolidBtn} disabled={pending || (hasPassword && !password)}>
            {pending && <Spinner />}
            {t("disable.submit")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function TwoFactorSection({
  enabled,
  hasPassword,
  email,
}: {
  enabled: boolean;
  hasPassword: boolean;
  email: string;
}) {
  const t = useTranslations("account.twoFactor");
  const [open, setOpen] = useState<"setup" | "regenerate" | "disable" | null>(null);
  const close = () => setOpen(null);

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex items-start gap-3.5 rounded-field bg-surface-2 p-4">
        <span className="flex size-10 flex-none items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
          <Icon name="shield" size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[14.5px] font-semibold text-text">{t("app")}</span>
            <StatusPill on={enabled}>{enabled ? t("on") : t("off")}</StatusPill>
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">{enabled ? t("onBody") : t("offBody")}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {enabled ? (
          <>
            <button type="button" className={btn} onClick={() => setOpen("regenerate")}>
              <Icon name="refresh" size={15} />
              {t("regenerate.trigger")}
            </button>
            <button type="button" className={dangerBtn} onClick={() => setOpen("disable")}>
              {t("disable.trigger")}
            </button>
          </>
        ) : (
          <button type="button" className={btnAccent} onClick={() => setOpen("setup")}>
            <Icon name="shield" size={15} />
            {t("setup.trigger")}
          </button>
        )}
      </div>
      {open === "setup" && <SetupModal hasPassword={hasPassword} email={email} onClose={close} />}
      {open === "regenerate" && <RegenerateModal hasPassword={hasPassword} email={email} onClose={close} />}
      {open === "disable" && <DisableModal hasPassword={hasPassword} onClose={close} />}
    </div>
  );
}
