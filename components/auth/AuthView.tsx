"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { useTheme } from "@/components/theme/ThemeProvider";
import { authClient } from "@/lib/auth-client";

type Mode = "login" | "signup";

const ERROR_MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "E-mail ou senha incorretos. Confira e tente de novo.",
  USER_ALREADY_EXISTS: "Já existe uma conta com esse e-mail. Tente entrar.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Já existe uma conta com esse e-mail. Tente entrar.",
  INVALID_EMAIL: "Esse e-mail não parece válido.",
  PASSWORD_TOO_SHORT: "A senha precisa ter pelo menos 8 caracteres.",
  PASSWORD_TOO_LONG: "A senha é longa demais.",
};

function translateError(code?: string, fallback?: string) {
  if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  return fallback || "Algo deu errado. Tente novamente em instantes.";
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.5 10S5.5 4.8 10 4.8 17.5 10 17.5 10 14.5 15.2 10 15.2 2.5 10 2.5 10z" />
      <circle cx="10" cy="10" r="2.4" />
      {off && <path d="M4 16L16 4" />}
    </svg>
  );
}

function HeroPreview() {
  return (
    <div className="mf-auth-preview">
      <div className="mf-card" style={{ maxWidth: 440, gap: 14 }}>
        <div className="mf-clabel" style={{ marginBottom: 0 }}>
          <span className="mf-label">Patrimônio total</span>
          <span className="mf-delta" style={{ color: "var(--pos)", background: "var(--pos-soft)", padding: "3px 9px" }}>
            <Icon name="arrow" size={12} sw={2.2} />
            2,4%
          </span>
        </div>
        <div className="mf-num" style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-0.03em" }}>R$ 284.750</div>
        <svg viewBox="0 0 320 96" style={{ width: "100%", display: "block" }} aria-hidden>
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
      <div className="mf-auth-chip" style={{ top: -18, right: 8, color: "var(--pos)" }}>
        <Icon name="trend" size={15} sw={1.9} />
        +R$ 6.680 este mês
      </div>
      <div className="mf-auth-chip alt" style={{ bottom: -16, left: 22, color: "var(--accent-soft-text)" }}>
        <Icon name="target" size={15} sw={1.9} />
        Reserva de emergência · 82%
      </div>
    </div>
  );
}

export function AuthView({ next }: { next: string }) {
  const { mode: themeMode, toggleMode } = useTheme();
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
    <div className="mf-auth">
      <aside className="mf-auth-side">
        <span className="glow" style={{ width: 420, height: 420, top: -140, left: -120, background: "var(--accent-soft)" }} />
        <span className="glow" style={{ width: 360, height: 360, bottom: -120, right: -100, background: "var(--pos-soft)" }} />

        <div className="mf-brand" style={{ padding: 0, position: "relative", zIndex: 1 }}>
          <div className="mf-logo">
            <svg width="18" height="18" viewBox="0 0 20 20">
              <path d="M4 13.5l4-5 3.5 3L16 5.5" fill="none" stroke="var(--accent-text)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div style={{ lineHeight: 1.15 }}>
            <div style={{ fontSize: 14.5, fontWeight: 700, letterSpacing: "-0.015em" }}>Minhas Finanças</div>
            <div style={{ fontSize: 11, color: "var(--faint)", letterSpacing: "0.02em" }}>Patrimônio pessoal</div>
          </div>
        </div>

        <div className="mf-auth-hero">
          <h1 className="mf-auth-h1">
            Seu dinheiro inteiro, <em>num lugar só.</em>
          </h1>
          <p className="mf-auth-sub">
            Contas, cartões, investimentos, metas e cofrinhos — acompanhe seu patrimônio crescer com um panorama claro e bonito.
          </p>
          <HeroPreview />
        </div>

        <div style={{ position: "relative", zIndex: 1, fontSize: 12, color: "var(--faint)" }}>
          © {new Date().getFullYear()} Minhas Finanças
        </div>
      </aside>

      <main className="mf-auth-right">
        <button
          className="mf-iconbtn"
          style={{ position: "absolute", top: 22, right: 24 }}
          onClick={toggleMode}
          title={themeMode === "dark" ? "Tema claro" : "Tema escuro"}
        >
          <Icon name={themeMode === "dark" ? "sun" : "moon"} size={18} />
        </button>

        <div className="mf-auth-card mf-fade">
          <div>
            <div className="mf-auth-title">{mode === "login" ? "Bem-vindo de volta" : "Crie sua conta"}</div>
            <div className="mf-auth-caption">
              {mode === "login"
                ? "Entre para ver o panorama do seu patrimônio."
                : "Leva menos de um minuto. Sem cartão, sem pegadinha."}
            </div>
          </div>

          <div className="mf-auth-seg" role="tablist">
            <button type="button" className={mode === "login" ? "on" : ""} onClick={() => switchMode("login")}>
              Entrar
            </button>
            <button type="button" className={mode === "signup" ? "on" : ""} onClick={() => switchMode("signup")}>
              Criar conta
            </button>
          </div>

          <form className="mf-auth-form" onSubmit={handleSubmit}>
            {mode === "signup" && (
              <div className="mf-field">
                <label className="mf-field-label" htmlFor="auth-name">
                  <span>Nome</span>
                </label>
                <div className="mf-input">
                  <input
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

            <div className="mf-field">
              <label className="mf-field-label" htmlFor="auth-email">
                <span>E-mail</span>
              </label>
              <div className="mf-input">
                <input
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

            <div className="mf-field">
              <label className="mf-field-label" htmlFor="auth-password">
                <span>Senha</span>
                {mode === "login" && (
                  <button type="button" className="mf-forgot" disabled title="Recuperação de senha chega em breve">
                    Esqueci minha senha
                    <span className="mf-tag" style={{ background: "var(--accent-soft)", color: "var(--accent-soft-text)" }}>em breve</span>
                  </button>
                )}
              </label>
              <div className="mf-input">
                <input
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
                  className="mf-eye"
                  onClick={() => setShowPassword((v) => !v)}
                  title={showPassword ? "Ocultar senha" : "Mostrar senha"}
                >
                  <EyeIcon off={showPassword} />
                </button>
              </div>
            </div>

            {error && (
              <div className="mf-auth-err" role="alert">
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" style={{ flexShrink: 0, marginTop: 1 }}>
                  <circle cx="10" cy="10" r="7.5" />
                  <path d="M10 6.5v4M10 13.6h0" />
                </svg>
                {error}
              </div>
            )}

            <button className="mf-auth-submit" type="submit" disabled={pending}>
              {pending && <span className="mf-spin" />}
              {pending
                ? mode === "login" ? "Entrando…" : "Criando conta…"
                : mode === "login" ? "Entrar" : "Criar conta grátis"}
            </button>
          </form>

          <div className="mf-auth-foot">
            {mode === "login" ? (
              <>
                Ainda não tem conta? <button type="button" onClick={() => switchMode("signup")}>Crie uma grátis</button>
              </>
            ) : (
              <>
                Já tem conta? <button type="button" onClick={() => switchMode("login")}>Entre por aqui</button>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
