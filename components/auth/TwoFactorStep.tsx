"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AuthError, AuthHeading, Spinner, authInput, authLink, authSubmit } from "@/components/auth/AuthShell";
import { useTranslateAuthError } from "@/components/auth/AuthView";
import { authClient } from "@/lib/auth-client";
import { normalizeBackupCode, normalizeTotpCode } from "@/lib/two-factor-setup";
import { field, fieldLabel, inputWrap } from "@/lib/ui";

export function TwoFactorStep({ next, onBack }: { next: string; onBack: () => void }) {
  const router = useRouter();
  const t = useTranslations("auth.twoFactor");
  const translateAuthError = useTranslateAuthError();
  const [method, setMethod] = useState<"totp" | "backup">("totp");
  const [code, setCode] = useState("");
  const [trustDevice, setTrustDevice] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = method === "totp" ? code.length === 6 : code.length >= 8;

  const switchMethod = () => {
    setMethod((current) => (current === "totp" ? "backup" : "totp"));
    setCode("");
    setError(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending || !ready) return;
    setPending(true);
    setError(null);
    const { error: authError } =
      method === "totp"
        ? await authClient.twoFactor.verifyTotp({ code, trustDevice })
        : await authClient.twoFactor.verifyBackupCode({ code, trustDevice });
    if (authError) {
      setPending(false);
      if (authError.code === "INVALID_CODE") return setError(t("invalidCode"));
      if (authError.code === "INVALID_BACKUP_CODE") return setError(t("invalidBackup"));
      if (authError.code === "INVALID_TWO_FACTOR_COOKIE") return setError(t("expired"));
      return setError(translateAuthError(authError));
    }
    router.push(next);
    router.refresh();
  };

  return (
    <>
      <AuthHeading title={t("title")} subtitle={method === "totp" ? t("subtitleTotp") : t("subtitleBackup")} />
      <form className="flex flex-col gap-3.75" onSubmit={submit}>
        <div className={field}>
          <label className={fieldLabel} htmlFor="two-factor-code">
            <span className="whitespace-nowrap">{method === "totp" ? t("code") : t("backupCode")}</span>
            <button
              type="button"
              className="cursor-pointer bg-transparent p-0 text-[12.5px] font-semibold text-accent-soft-text hover:underline"
              onClick={switchMethod}
            >
              {method === "totp" ? t("useBackup") : t("useTotp")}
            </button>
          </label>
          <div className={inputWrap}>
            <input
              key={method}
              className={`${authInput} font-mono tracking-[0.18em]`}
              id="two-factor-code"
              name="code"
              required
              autoFocus
              autoComplete="one-time-code"
              inputMode={method === "totp" ? "numeric" : "text"}
              maxLength={method === "totp" ? 6 : 24}
              placeholder={method === "totp" ? "123456" : "xxxxx-xxxxx"}
              value={code}
              onChange={(event) =>
                setCode(
                  method === "totp" ? normalizeTotpCode(event.target.value) : normalizeBackupCode(event.target.value),
                )
              }
            />
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] font-medium text-muted select-none">
          <span className="relative flex size-4.5 flex-none">
            <input
              type="checkbox"
              className="peer size-4.5 cursor-pointer appearance-none rounded-[6px] bg-surface-2 ring-1 ring-border-strong transition checked:bg-accent checked:ring-accent focus-visible:shadow-[0_0_0_4px_var(--accent-soft)] focus-visible:outline-none"
              checked={trustDevice}
              onChange={(event) => setTrustDevice(event.target.checked)}
            />
            <svg
              viewBox="0 0 20 20"
              aria-hidden
              className="pointer-events-none absolute inset-0 m-auto size-3.5 text-accent-text opacity-0 transition peer-checked:opacity-100"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4.5 10.5l3.5 3.5 7.5-8" />
            </svg>
          </span>
          {t("trustDevice")}
        </label>

        {error && <AuthError>{error}</AuthError>}

        <button className={authSubmit} type="submit" disabled={pending || !ready}>
          {pending && <Spinner />}
          {pending ? t("pending") : t("submit")}
        </button>
      </form>
      <div className="text-center text-[13px] text-faint">
        <button type="button" className={authLink} onClick={onBack}>
          {t("back")}
        </button>
      </div>
    </>
  );
}
