"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AuthError, Spinner } from "@/components/auth/AuthShell";
import { Icon } from "@/components/ui/Icon";
import { authClient } from "@/lib/auth-client";

export const altButton =
  "flex h-11.5 w-full cursor-pointer items-center justify-center gap-2.25 rounded-full bg-surface text-[14px] font-semibold text-text ring-1 ring-border transition hover:bg-surface-2 active:scale-[0.98] disabled:cursor-default disabled:opacity-70";

export function OrDivider() {
  const t = useTranslations("auth.demo");
  return (
    <div className="flex items-center gap-3 text-xs text-faint">
      <span className="h-px flex-1 bg-border" />
      {t("or")}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

export function GoogleLogo() {
  return (
    <svg width="17" height="17" viewBox="0 0 48 48" aria-hidden>
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

export function GoogleButton({ next, label }: { next: string; label: string }) {
  const t = useTranslations("auth.social");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.signIn.social({
      provider: "google",
      callbackURL: next,
      errorCallbackURL: "/login",
    });
    if (authError) {
      setPending(false);
      setError(authError.status === 429 ? t("errors.tooMany") : t("errors.generic"));
    }
  };

  return (
    <>
      <button type="button" className={altButton} onClick={start} disabled={pending}>
        {pending ? <Spinner /> : <GoogleLogo />}
        {label}
      </button>
      {error && <AuthError>{error}</AuthError>}
    </>
  );
}

export function PasskeyButton({ next }: { next: string }) {
  const router = useRouter();
  const t = useTranslations("auth.passkey");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    const { data, error: authError } = await authClient.signIn.passkey();
    if (authError || !data) {
      setPending(false);
      const code = authError && "code" in authError ? authError.code : undefined;
      if (code === "ERROR_CEREMONY_ABORTED" || code === "AUTH_CANCELLED") {
        return setError(t("cancelled"));
      }
      return setError(authError?.status === 429 ? t("tooMany") : t("failed"));
    }
    router.push(next);
    router.refresh();
  };

  return (
    <>
      <button type="button" className={altButton} onClick={start} disabled={pending}>
        {pending ? <Spinner /> : <Icon name="key" size={17} />}
        {t("signIn")}
      </button>
      {error && <AuthError>{error}</AuthError>}
    </>
  );
}
