"use client";

import { motion } from "motion/react";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  AuthError,
  AuthHeading,
  AuthShell,
  EmailField,
  MailNotice,
  PasswordField,
  Spinner,
  authInput,
  authLink,
  authSubmit,
} from "@/components/auth/AuthShell";
import { GoogleButton, OrDivider, PasskeyButton } from "@/components/auth/AltSignIn";
import { DemoButton } from "@/components/auth/DemoButton";
import { TwoFactorStep } from "@/components/auth/TwoFactorStep";
import { authClient } from "@/lib/auth-client";
import { field, fieldLabel, inputWrap } from "@/lib/ui";

export type AuthMode = "login" | "signup" | "forgot";
type Sent = { kind: "verify" | "reset"; email: string } | null;

const ERROR_KEYS = {
  INVALID_EMAIL_OR_PASSWORD: "invalidCredentials",
  DEMO_ACCOUNT: "demoAccount",
  USER_ALREADY_EXISTS: "userExists",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "userExists",
  INVALID_EMAIL: "invalidEmail",
  PASSWORD_TOO_SHORT: "passwordTooShort",
  PASSWORD_TOO_LONG: "passwordTooLong",
} as const;

const OAUTH_ERRORS: Record<string, "errors.notLinked" | "errors.emailMismatch" | "errors.linkedElsewhere"> = {
  account_not_linked: "errors.notLinked",
  unable_to_link_account: "errors.notLinked",
  "email_doesn't_match": "errors.emailMismatch",
  account_already_linked_to_different_user: "errors.linkedElsewhere",
};

export function useTranslateAuthError() {
  const t = useTranslations("auth.errors");
  return (error: { code?: string; message?: string; status?: number }) => {
    if (error.status === 429) return t("tooManyRequests");
    if (error.code && error.code in ERROR_KEYS) return t(ERROR_KEYS[error.code as keyof typeof ERROR_KEYS]);
    return t("generic");
  };
}

export function AuthView({
  next,
  initialMode = "login",
  demo = false,
  google = false,
  oauthError = null,
}: {
  next: string;
  initialMode?: AuthMode;
  demo?: boolean;
  google?: boolean;
  oauthError?: string | null;
}) {
  const router = useRouter();
  const t = useTranslations("auth");
  const translateAuthError = useTranslateAuthError();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const tSocial = useTranslations("auth.social");
  const [error, setError] = useState<string | null>(() =>
    oauthError ? tSocial(oauthError in OAUTH_ERRORS ? OAUTH_ERRORS[oauthError] : "errors.generic") : null,
  );
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState<Sent>(null);
  const [resent, setResent] = useState(false);
  const [twoFactor, setTwoFactor] = useState(false);

  useEffect(() => {
    if (mode !== "login" || twoFactor || sent) return;
    let active = true;
    const supported =
      typeof window !== "undefined" &&
      window.PublicKeyCredential &&
      typeof PublicKeyCredential.isConditionalMediationAvailable === "function";
    if (!supported) return;
    void PublicKeyCredential.isConditionalMediationAvailable().then(async (available) => {
      if (!available || !active) return;
      const { data } = await authClient.signIn.passkey({ autoFill: true });
      if (data && active) {
        router.push(next);
        router.refresh();
      }
    });
    return () => {
      active = false;
    };
  }, [mode, twoFactor, sent, next, router]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setSent(null);
    setResent(false);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setError(null);

    if (mode === "signup" && name.trim().length < 2) {
      setError(t("validation.nameTooShort"));
      return;
    }
    if (mode !== "forgot" && password.length < 8) {
      setError(t("errors.passwordTooShort"));
      return;
    }

    setPending(true);
    const cleanEmail = email.trim();

    if (mode === "forgot") {
      const { error: authError } = await authClient.requestPasswordReset({
        email: cleanEmail,
        redirectTo: "/redefinir-senha",
      });
      setPending(false);
      if (authError) return setError(translateAuthError(authError));
      setSent({ kind: "reset", email: cleanEmail });
      return;
    }

    if (mode === "signup") {
      const { error: authError } = await authClient.signUp.email({
        name: name.trim(),
        email: cleanEmail,
        password,
        callbackURL: "/verificar-email",
      });
      setPending(false);
      if (authError) return setError(translateAuthError(authError));
      setSent({ kind: "verify", email: cleanEmail });
      return;
    }

    const { data, error: authError } = await authClient.signIn.email({
      email: cleanEmail,
      password,
      callbackURL: "/verificar-email",
    });
    if (authError) {
      setPending(false);
      if (authError.code === "EMAIL_NOT_VERIFIED") return setSent({ kind: "verify", email: cleanEmail });
      return setError(translateAuthError(authError));
    }
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
      setPending(false);
      setPassword("");
      setTwoFactor(true);
      return;
    }
    router.push(next);
    router.refresh();
  };

  const resend = async () => {
    if (!sent || pending) return;
    setPending(true);
    setError(null);
    const { error: authError } =
      sent.kind === "verify"
        ? await authClient.sendVerificationEmail({ email: sent.email, callbackURL: "/verificar-email" })
        : await authClient.requestPasswordReset({ email: sent.email, redirectTo: "/redefinir-senha" });
    setPending(false);
    if (authError) return setError(translateAuthError(authError));
    setResent(true);
  };

  if (twoFactor) {
    return (
      <AuthShell>
        <TwoFactorStep next={next} onBack={() => setTwoFactor(false)} />
      </AuthShell>
    );
  }

  if (sent) {
    return (
      <AuthShell>
        <AuthHeading title={t(`sent.${sent.kind}.title`)} subtitle={t(`sent.${sent.kind}.subtitle`)} />
        <MailNotice email={sent.email}>
          <button
            type="button"
            className="mt-1 inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-surface px-4 py-2.25 text-[13px] font-semibold text-text transition hover:border-border-strong hover:bg-surface-hover disabled:cursor-default disabled:opacity-60"
            onClick={resend}
            disabled={pending || resent}
          >
            {pending && <Spinner />}
            {resent ? t("sent.resent") : t("sent.resend")}
          </button>
        </MailNotice>
        {error && <AuthError>{error}</AuthError>}
        <div className="text-center text-[13px] text-faint">
          <button type="button" className={authLink} onClick={() => switchMode("login")}>
            {t("sent.backToLogin")}
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <AuthHeading title={t(`modes.${mode}.title`)} subtitle={t(`modes.${mode}.subtitle`)} />

      {mode !== "forgot" && (
        <div className="grid grid-cols-2 gap-1 rounded-full bg-surface-2 p-1" role="tablist">
          {(["login", "signup"] as const).map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={mode === item}
              className={`relative h-10 cursor-pointer rounded-full text-[13.5px] font-semibold transition-colors ${
                mode === item ? "text-text" : "text-muted hover:text-text"
              }`}
              onClick={() => switchMode(item)}
            >
              {mode === item && (
                <motion.span
                  layoutId="auth-tab"
                  className="absolute inset-0 rounded-full bg-surface shadow-[0_1px_3px_rgba(16,18,30,0.12)]"
                  transition={{ type: "spring", stiffness: 500, damping: 38 }}
                />
              )}
              <span className="relative">{t(`tabs.${item}`)}</span>
            </button>
          ))}
        </div>
      )}

      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        {mode === "signup" && (
          <div className={field}>
            <label className={fieldLabel} htmlFor="auth-name">
              <span className="whitespace-nowrap">{t("fields.name")}</span>
            </label>
            <div className={inputWrap}>
              <input
                className={authInput}
                id="auth-name"
                name="name"
                required
                maxLength={80}
                placeholder={t("fields.namePlaceholder")}
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
          </div>
        )}

        <EmailField value={email} onChange={setEmail} autoComplete={mode === "login" ? "username webauthn" : "email"} />

        {mode !== "forgot" && (
          <PasswordField
            id="auth-password"
            label={t("fields.password")}
            value={password}
            onChange={setPassword}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            placeholder={mode === "signup" ? t("fields.passwordPlaceholderNew") : t("fields.passwordPlaceholderLogin")}
            action={
              mode === "login" && (
                <button
                  type="button"
                  className="cursor-pointer bg-transparent p-0 text-[12.5px] font-semibold text-accent-soft-text hover:underline"
                  onClick={() => switchMode("forgot")}
                >
                  {t("fields.forgotPassword")}
                </button>
              )
            }
          />
        )}

        {error && <AuthError>{error}</AuthError>}

        <button className={authSubmit} type="submit" disabled={pending}>
          {pending && <Spinner />}
          {pending ? t(`modes.${mode}.pending`) : t(`modes.${mode}.submit`)}
        </button>

        {mode === "signup" && (
          <p className="text-center text-xs leading-relaxed text-faint">
            {t.rich("legal", {
              terms: (chunks) => (
                <Link href="/termos" className="font-semibold text-muted underline hover:text-text">
                  {chunks}
                </Link>
              ),
              privacy: (chunks) => (
                <Link href="/privacidade" className="font-semibold text-muted underline hover:text-text">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        )}
      </form>

      {mode === "login" && (
        <div className="flex flex-col gap-2.5">
          <OrDivider />
          <PasskeyButton next={next} />
          {google && <GoogleButton next={next} label={tSocial("google.signIn")} />}
          {demo && <DemoButton divider={false} />}
        </div>
      )}

      {mode === "signup" && google && (
        <div className="flex flex-col gap-2.5">
          <OrDivider />
          <GoogleButton next={next} label={tSocial("google.signUp")} />
        </div>
      )}

      <div className="text-center text-[13px] leading-relaxed text-faint">
        {mode === "login" && (
          <>
            {t("switch.noAccount")}{" "}
            <button type="button" className={authLink} onClick={() => switchMode("signup")}>
              {t("switch.createFree")}
            </button>
          </>
        )}
        {mode === "signup" && (
          <>
            {t("switch.hasAccount")}{" "}
            <button type="button" className={authLink} onClick={() => switchMode("login")}>
              {t("switch.signIn")}
            </button>
          </>
        )}
        {mode === "forgot" && (
          <>
            {t("switch.remembered")}{" "}
            <button type="button" className={authLink} onClick={() => switchMode("login")}>
              {t("switch.backToLogin")}
            </button>
          </>
        )}
      </div>
    </AuthShell>
  );
}
