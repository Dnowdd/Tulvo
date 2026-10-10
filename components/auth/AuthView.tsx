"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { authClient } from "@/lib/auth-client";
import { card, field, fieldLabel, inputWrap, label, logo, num, tag } from "@/lib/ui";

type Mode = "login" | "signup";

const ERROR_MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "E-mail ou senha incorretos. Confira e tente de novo.",
  USER_ALREADY_EXISTS: "Já existe uma conta com esse e-mail. Tente entrar.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Já existe uma conta com esse e-mail. Tente entrar.",
  INVALID_EMAIL: "Esse e-mail não parece válido.",
  PASSWORD_TOO_SHORT: "A senha precisa ter pelo menos 8 caracteres.",
  PASSWORD_TOO_LONG: "A senha é longa demais.",
};

const authInput =
  "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

function translateError(code?: string, fallback?: string) {
  if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  return fallback || "Algo deu errado. Tente novamente em instantes.";
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2.5 10S5.5 4.8 10 4.8 17.5 10 17.5 10 14.5 15.2 10 15.2 2.5 10 2.5 10z" />
      <circle cx="10" cy="10" r="2.4" />
      {off && <path d="M4 16L16 4" />}
    </svg>
  );
}

function HeroPreview() {
  return (
    <div className="relative z-1 mt-8.5">
      <div className={`${card} max-w-[440px] gap-3.5`}>
        <div className="flex items-center justify-between">
          <span className={label}>Patrimônio total</span>
          <span className="inline-flex items-center gap-0.75 rounded-[20px] bg-pos-soft px-2.25 py-0.75 text-[12.5px] font-semibold text-pos">
            <Icon name="arrow" size={12} sw={2.2} />
            2,4%
          </span>
        </div>
        <div className={`${num} text-[30px] font-extrabold tracking-[-0.03em]`}>R$ 284.750</div>
        <svg viewBox="0 0 320 96" className="block w-full" aria-hidden>
          <defs>
            <linearGradient id="authFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M0,72 C28,66 46,74 72,60 C98,46 112,58 142,46 C172,34 188,46 216,30 C244,16 272,26 320,10 L320,96 L0,96 Z"
            fill="url(#authFill)"
          />
          <path
            d="M0,72 C28,66 46,74 72,60 C98,46 112,58 142,46 C172,34 188,46 216,30 C244,16 272,26 320,10"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="320" cy="10" r="4" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2.5" />
        </svg>
      </div>
      <div className="absolute -top-4.5 right-2 flex items-center gap-2 rounded-xl border border-border bg-surface px-3.25 py-2.25 text-[12.5px] font-semibold whitespace-nowrap text-pos shadow-popover motion-safe:animate-float">
        <Icon name="trend" size={15} sw={1.9} />
        +R$ 6.680 este mês
      </div>
      <div className="absolute -bottom-4 left-5.5 flex items-center gap-2 rounded-xl border border-border bg-surface px-3.25 py-2.25 text-[12.5px] font-semibold whitespace-nowrap text-accent-soft-text shadow-popover motion-safe:animate-float motion-safe:[animation-delay:-2.7s]">
        <Icon name="target" size={15} sw={1.9} />
        Reserva de emergência · 82%
      </div>
    </div>
  );
}

export function AuthView({ next }: { next: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setError(null);

    if (mode === "signup" && name.trim().length < 2) {
      setError("Conta nova precisa de um nome (pelo menos 2 letras).");
      return;
    }
    if (password.length < 8) {
      setError("A senha precisa ter pelo menos 8 caracteres.");
      return;
    }

    setPending(true);
    const { error: authError } =
      mode === "login"
        ? await authClient.signIn.email({ email: email.trim(), password })
        : await authClient.signUp.email({ name: name.trim(), email: email.trim(), password });

    if (authError) {
      setError(translateError(authError.code, authError.message));
      setPending(false);
      return;
    }

    router.push(next);
    router.refresh();
  };

  return (
    <div className="grid h-full min-h-screen grid-cols-[1.05fr_1fr] max-[940px]:grid-cols-1">
      <aside className="relative flex flex-col overflow-hidden border-r border-border bg-panel px-13 py-11 transition-colors duration-400 max-[940px]:hidden">
        <span className="pointer-events-none absolute -top-35 -left-30 size-105 rounded-full bg-accent-soft opacity-50 blur-[70px]" />
        <span className="pointer-events-none absolute -right-25 -bottom-30 size-90 rounded-full bg-pos-soft opacity-50 blur-[70px]" />

        <div className="relative z-1 flex items-center gap-2.75">
          <div className={logo}>
            <svg width="18" height="18" viewBox="0 0 20 20">
              <path
                d="M4 13.5l4-5 3.5 3L16 5.5"
                fill="none"
                stroke="var(--accent-text)"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div className="leading-[1.15]">
            <div className="text-[14.5px] font-bold tracking-[-0.015em]">Minhas Finanças</div>
            <div className="text-[11px] tracking-[0.02em] text-faint">Patrimônio pessoal</div>
          </div>
        </div>

        <div className="relative z-1 my-auto flex max-w-[480px] flex-col gap-4.5">
          <h1 className="text-4xl leading-[1.12] font-extrabold tracking-[-0.035em] text-text">
            Seu dinheiro inteiro, <em className="text-accent-soft-text not-italic">num lugar só.</em>
          </h1>
          <p className="max-w-[400px] text-[15px] leading-relaxed text-muted">
            Contas, cartões, investimentos, metas e cofrinhos — acompanhe seu patrimônio crescer com um panorama claro e
            bonito.
          </p>
          <HeroPreview />
        </div>

        <div className="relative z-1 text-xs text-faint">© {new Date().getFullYear()} Minhas Finanças</div>
      </aside>

      <main className="relative flex items-center justify-center bg-bg px-7 py-10 transition-colors duration-400">
        <div className="flex w-full max-w-[410px] flex-col gap-5.5 motion-safe:animate-fade">
          <div>
            <div className="text-[26px] font-extrabold tracking-[-0.03em] text-text">
              {mode === "login" ? "Bem-vindo de volta" : "Crie sua conta"}
            </div>
            <div className="mt-1.5 text-sm leading-normal text-muted">
              {mode === "login"
                ? "Entre para ver o panorama do seu patrimônio."
                : "Leva menos de um minuto. Sem cartão, sem pegadinha."}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-field border border-border bg-surface-2 p-1" role="tablist">
            {(["login", "signup"] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={`h-9.5 cursor-pointer rounded-[calc(var(--radius-sm)-4px)] text-[13.5px] font-semibold transition ${
                  mode === m ? "bg-surface text-text shadow-card" : "bg-transparent text-muted hover:text-text"
                }`}
                onClick={() => switchMode(m)}
              >
                {m === "login" ? "Entrar" : "Criar conta"}
              </button>
            ))}
          </div>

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
                    placeholder="Como podemos te chamar?"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className={field}>
              <label className={fieldLabel} htmlFor="auth-email">
                <span className="whitespace-nowrap">E-mail</span>
              </label>
              <div className={inputWrap}>
                <input
                  className={authInput}
                  id="auth-email"
                  name="email"
                  type="email"
                  required
                  placeholder="voce@exemplo.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div className={field}>
              <label className={fieldLabel} htmlFor="auth-password">
                <span className="whitespace-nowrap">Senha</span>
                {mode === "login" && (
                  <button
                    type="button"
                    className="inline-flex cursor-not-allowed items-center gap-1.25 bg-transparent p-0 text-[12.5px] font-semibold text-faint"
                    disabled
                    title="Recuperação de senha chega em breve"
                  >
                    Esqueci minha senha
                    <span className={`${tag} bg-accent-soft text-accent-soft-text`}>em breve</span>
                  </button>
                )}
              </label>
              <div className={inputWrap}>
                <input
                  className={authInput}
                  id="auth-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  placeholder={mode === "signup" ? "Mínimo de 8 caracteres" : "Sua senha"}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="flex cursor-pointer rounded-md bg-transparent p-1 text-faint transition-colors hover:text-text"
                  onClick={() => setShowPassword((v) => !v)}
                  title={showPassword ? "Ocultar senha" : "Mostrar senha"}
                >
                  <EyeIcon off={showPassword} />
                </button>
              </div>
            </div>

            {error && (
              <div
                className="flex items-start gap-2.25 rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] leading-[1.45] font-semibold text-neg"
                role="alert"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  className="mt-px shrink-0"
                >
                  <circle cx="10" cy="10" r="7.5" />
                  <path d="M10 6.5v4M10 13.6h0" />
                </svg>
                {error}
              </div>
            )}

            <button
              className="flex h-12 cursor-pointer items-center justify-center gap-2.25 rounded-field bg-accent text-[14.5px] font-bold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:shadow-[0_6px_18px_-6px_var(--accent)] hover:brightness-[1.07] active:scale-[0.98] disabled:cursor-default disabled:opacity-65 disabled:shadow-none disabled:brightness-100"
              type="submit"
              disabled={pending}
            >
              {pending && (
                <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              )}
              {pending
                ? mode === "login"
                  ? "Entrando…"
                  : "Criando conta…"
                : mode === "login"
                  ? "Entrar"
                  : "Criar conta grátis"}
            </button>
          </form>

          <div className="text-center text-[13px] leading-relaxed text-faint">
            {mode === "login" ? (
              <>
                Ainda não tem conta?{" "}
                <button
                  type="button"
                  className="cursor-pointer bg-transparent p-0 font-bold text-accent-soft-text hover:underline"
                  onClick={() => switchMode("signup")}
                >
                  Crie uma grátis
                </button>
              </>
            ) : (
              <>
                Já tem conta?{" "}
                <button
                  type="button"
                  className="cursor-pointer bg-transparent p-0 font-bold text-accent-soft-text hover:underline"
                  onClick={() => switchMode("login")}
                >
                  Entre por aqui
                </button>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
