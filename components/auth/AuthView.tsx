"use client";

import { motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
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
import { DemoButton } from "@/components/auth/DemoButton";
import { authClient } from "@/lib/auth-client";
import { field, fieldLabel, inputWrap } from "@/lib/ui";

export type AuthMode = "login" | "signup" | "forgot";
type Sent = { kind: "verify" | "reset"; email: string } | null;

const ERROR_MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "E-mail ou senha incorretos. Confira e tente de novo.",
  DEMO_ACCOUNT: "Isso não está disponível na conta de demonstração.",
  USER_ALREADY_EXISTS: "Já existe uma conta com esse e-mail. Tente entrar.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Já existe uma conta com esse e-mail. Tente entrar.",
  INVALID_EMAIL: "Esse e-mail não parece válido.",
  PASSWORD_TOO_SHORT: "A senha precisa ter pelo menos 8 caracteres.",
  PASSWORD_TOO_LONG: "A senha pode ter no máximo 128 caracteres.",
};

export function translateAuthError(error: { code?: string; message?: string; status?: number }) {
  if (error.status === 429) return "Muitas tentativas seguidas. Espere um pouco e tente de novo.";
  if (error.code && ERROR_MESSAGES[error.code]) return ERROR_MESSAGES[error.code];
  return "Algo deu errado. Tente novamente em instantes.";
}

const copy: Record<AuthMode, { title: string; subtitle: string; submit: string; pending: string }> = {
  login: {
    title: "Bem-vindo de volta",
    subtitle: "Entre para ver o panorama do seu patrimônio.",
    submit: "Entrar",
    pending: "Entrando…",
  },
  signup: {
    title: "Crie sua conta",
    subtitle: "Leva menos de um minuto. Sem cartão, sem pegadinha.",
    submit: "Criar conta grátis",
    pending: "Criando conta…",
  },
  forgot: {
    title: "Esqueceu a senha?",
    subtitle: "Informe seu e-mail e enviaremos um link para você criar uma nova.",
    submit: "Enviar link",
    pending: "Enviando…",
  },
};

export function AuthView({
  next,
  initialMode = "login",
  demo = false,
}: {
  next: string;
  initialMode?: AuthMode;
  demo?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState<Sent>(null);
  const [resent, setResent] = useState(false);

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
      setError("Conta nova precisa de um nome (pelo menos 2 letras).");
      return;
    }
    if (mode !== "forgot" && password.length < 8) {
      setError("A senha precisa ter pelo menos 8 caracteres.");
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

    const { error: authError } = await authClient.signIn.email({
      email: cleanEmail,
      password,
      callbackURL: "/verificar-email",
    });
    if (authError) {
      setPending(false);
      if (authError.code === "EMAIL_NOT_VERIFIED") return setSent({ kind: "verify", email: cleanEmail });
      return setError(translateAuthError(authError));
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

  if (sent) {
    return (
      <AuthShell>
        <AuthHeading
          title={sent.kind === "verify" ? "Confirme seu e-mail" : "Confira seu e-mail"}
          subtitle={
            sent.kind === "verify"
              ? "Sua conta está quase pronta. Clique no link que enviamos para ativá-la."
              : "Se existir uma conta com esse e-mail, você vai receber um link para criar uma nova senha."
          }
        />
        <MailNotice email={sent.email}>
          <button
            type="button"
            className="mt-1 inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-surface px-4 py-2.25 text-[13px] font-semibold text-text transition hover:border-border-strong hover:bg-surface-hover disabled:cursor-default disabled:opacity-60"
            onClick={resend}
            disabled={pending || resent}
          >
            {pending && <Spinner />}
            {resent ? "Link reenviado" : "Reenviar link"}
          </button>
        </MailNotice>
        {error && <AuthError>{error}</AuthError>}
        <div className="text-center text-[13px] text-faint">
          <button type="button" className={authLink} onClick={() => switchMode("login")}>
            Voltar para o login
          </button>
        </div>
      </AuthShell>
    );
  }

  const text = copy[mode];

  return (
    <AuthShell>
      <AuthHeading title={text.title} subtitle={text.subtitle} />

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
              <span className="relative">{item === "login" ? "Entrar" : "Criar conta"}</span>
            </button>
          ))}
        </div>
      )}

      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        {mode === "signup" && (
          <div className={field}>
            <label className={fieldLabel} htmlFor="auth-name">
              <span className="whitespace-nowrap">Nome</span>
            </label>
            <div className={inputWrap}>
              <input
                className={authInput}
                id="auth-name"
                name="name"
                required
                maxLength={80}
                placeholder="Como podemos te chamar?"
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
          </div>
        )}

        <EmailField value={email} onChange={setEmail} />

        {mode !== "forgot" && (
          <PasswordField
            id="auth-password"
            label="Senha"
            value={password}
            onChange={setPassword}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            placeholder={mode === "signup" ? "Mínimo de 8 caracteres" : "Sua senha"}
            action={
              mode === "login" && (
                <button
                  type="button"
                  className="cursor-pointer bg-transparent p-0 text-[12.5px] font-semibold text-accent-soft-text hover:underline"
                  onClick={() => switchMode("forgot")}
                >
                  Esqueci minha senha
                </button>
              )
            }
          />
        )}

        {error && <AuthError>{error}</AuthError>}

        <button className={authSubmit} type="submit" disabled={pending}>
          {pending && <Spinner />}
          {pending ? text.pending : text.submit}
        </button>

        {mode === "signup" && (
          <p className="text-center text-xs leading-relaxed text-faint">
            Ao criar a conta, você concorda com os{" "}
            <Link href="/termos" className="font-semibold text-muted underline hover:text-text">
              Termos de uso
            </Link>{" "}
            e a{" "}
            <Link href="/privacidade" className="font-semibold text-muted underline hover:text-text">
              Política de privacidade
            </Link>
            .
          </p>
        )}
      </form>

      {demo && mode === "login" && <DemoButton />}

      <div className="text-center text-[13px] leading-relaxed text-faint">
        {mode === "login" && (
          <>
            Ainda não tem conta?{" "}
            <button type="button" className={authLink} onClick={() => switchMode("signup")}>
              Crie uma grátis
            </button>
          </>
        )}
        {mode === "signup" && (
          <>
            Já tem conta?{" "}
            <button type="button" className={authLink} onClick={() => switchMode("login")}>
              Entre por aqui
            </button>
          </>
        )}
        {mode === "forgot" && (
          <>
            Lembrou a senha?{" "}
            <button type="button" className={authLink} onClick={() => switchMode("login")}>
              Voltar para o login
            </button>
          </>
        )}
      </div>
    </AuthShell>
  );
}
