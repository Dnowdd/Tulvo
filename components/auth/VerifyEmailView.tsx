"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  AuthError,
  AuthHeading,
  AuthShell,
  EmailField,
  MailNotice,
  Spinner,
  authSubmit,
} from "@/components/auth/AuthShell";
import { useTranslateAuthError } from "@/components/auth/AuthView";
import { authClient } from "@/lib/auth-client";

export function VerifyEmailView({ expired }: { expired: boolean }) {
  const t = useTranslations("auth.verify");
  const translateAuthError = useTranslateAuthError();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    const clean = email.trim();
    const { error: authError } = await authClient.sendVerificationEmail({
      email: clean,
      callbackURL: "/verificar-email",
    });
    setPending(false);
    if (authError) return setError(translateAuthError(authError));
    setSentTo(clean);
  };

  if (sentTo) {
    return (
      <AuthShell>
        <AuthHeading title={t("sentTitle")} subtitle={t("sentSubtitle")} />
        <MailNotice email={sentTo} />
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <AuthHeading title={expired ? t("expiredTitle") : t("invalidTitle")} subtitle={t("subtitle")} />
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <EmailField value={email} onChange={setEmail} />
        {error && <AuthError>{error}</AuthError>}
        <button className={authSubmit} type="submit" disabled={pending}>
          {pending && <Spinner />}
          {pending ? t("pending") : t("submit")}
        </button>
      </form>
      <div className="text-center text-[13px] text-faint">
        <Link href="/login" className="font-bold text-accent-soft-text hover:underline">
          {t("backToLogin")}
        </Link>
      </div>
    </AuthShell>
  );
}
