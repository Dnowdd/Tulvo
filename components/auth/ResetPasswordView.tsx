"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AuthError, AuthHeading, AuthShell, PasswordField, Spinner, authSubmit } from "@/components/auth/AuthShell";
import { useTranslateAuthError } from "@/components/auth/AuthView";
import { authClient } from "@/lib/auth-client";

export function ResetPasswordView({ token }: { token: string | null }) {
  const t = useTranslations("auth.reset");
  const tAuth = useTranslations("auth");
  const tCommon = useTranslations("common");
  const translateAuthError = useTranslateAuthError();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [invalid, setInvalid] = useState(!token);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending || !token) return;
    setError(null);
    if (password.length < 8) return setError(tAuth("errors.passwordTooShort"));
    if (password !== confirm) return setError(tAuth("validation.passwordMismatch"));
    setPending(true);
    const { error: authError } = await authClient.resetPassword({ newPassword: password, token });
    setPending(false);
    if (authError) {
      if (authError.code === "INVALID_TOKEN") return setInvalid(true);
      return setError(translateAuthError(authError));
    }
    setDone(true);
  };

  if (invalid) {
    return (
      <AuthShell>
        <AuthHeading title={t("invalidTitle")} subtitle={t("invalidSubtitle")} />
        <Link href="/login?modo=recuperar" className={authSubmit}>
          {t("requestNew")}
        </Link>
      </AuthShell>
    );
  }

  if (done) {
    return (
      <AuthShell>
        <AuthHeading title={t("doneTitle")} subtitle={t("doneSubtitle")} />
        <Link href="/login" className={authSubmit}>
          {t("goToLogin")}
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <AuthHeading title={t("title")} subtitle={t("subtitle")} />
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <PasswordField
          id="new-password"
          label={t("newPassword")}
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          placeholder={tAuth("fields.passwordPlaceholderNew")}
        />
        <PasswordField
          id="confirm-password"
          label={t("confirmPassword")}
          value={confirm}
          onChange={setConfirm}
          autoComplete="new-password"
          placeholder={t("confirmPlaceholder")}
        />
        {error && <AuthError>{error}</AuthError>}
        <button className={authSubmit} type="submit" disabled={pending}>
          {pending && <Spinner />}
          {pending ? tCommon("actions.saving") : t("submit")}
        </button>
      </form>
    </AuthShell>
  );
}
