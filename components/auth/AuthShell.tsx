"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Guilloche } from "@/components/ui/Guilloche";
import { Icon } from "@/components/ui/Icon";
import { card, field, fieldLabel, inputWrap, label, logo, num } from "@/lib/ui";

export const authInput =
  "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

export const authSubmit =
  "flex h-12 cursor-pointer items-center justify-center gap-2.25 rounded-field bg-accent text-[14.5px] font-bold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:shadow-[0_6px_18px_-6px_var(--accent)] hover:brightness-[1.07] active:scale-[0.98] disabled:cursor-default disabled:opacity-65 disabled:shadow-none disabled:brightness-100";

export const authLink = "cursor-pointer bg-transparent p-0 font-bold text-accent-soft-text hover:underline";

export function EyeIcon({ off }: { off: boolean }) {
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
      <div className={`${card} mf-note relative max-w-[440px] gap-3.5 overflow-hidden`}>
        <Guilloche />
        <div className="relative flex items-center justify-between">
          <span className={label}>Patrimônio total</span>
          <span className="inline-flex items-center gap-0.75 rounded-[20px] bg-pos-soft px-2.25 py-0.75 text-[12.5px] font-semibold text-pos">
            <Icon name="arrow" size={12} sw={2.2} />
            2,4%
          </span>
        </div>
        <div className={`${num} relative font-display text-[34px] font-bold tracking-[-0.03em]`}>R$ 284.750</div>
        <svg viewBox="0 0 320 96" className="relative block w-full overflow-visible" aria-hidden>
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

export function AuthShell({ children }: { children: ReactNode }) {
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
          <h1 className="font-display text-[44px] leading-[1.05] font-bold tracking-[-0.035em] text-balance text-text">
            Seu dinheiro inteiro, num lugar só.
          </h1>
          <p className="max-w-[400px] text-[15px] leading-relaxed text-muted">
            Contas, cartões, investimentos, metas e cofrinhos — acompanhe seu patrimônio crescer com um panorama claro e
            bonito.
          </p>
          <HeroPreview />
        </div>

        <div className="relative z-1 text-xs text-faint">© {new Date().getFullYear()} Minhas Finanças</div>
      </aside>

      <main className="relative flex flex-col items-center justify-center bg-bg px-7 py-10 transition-colors duration-400">
        <div className="flex w-full max-w-[410px] flex-col gap-5.5 motion-safe:animate-fade">{children}</div>
        <nav className="mt-10 flex gap-4 text-xs text-faint">
          <Link href="/termos" className="hover:text-text hover:underline">
            Termos de uso
          </Link>
          <Link href="/privacidade" className="hover:text-text hover:underline">
            Privacidade
          </Link>
        </nav>
      </main>
    </div>
  );
}

export function AuthHeading({ title, subtitle }: { title: string; subtitle: ReactNode }) {
  return (
    <div>
      <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] text-text">{title}</h1>
      <div className="mt-1.5 text-sm leading-normal text-muted">{subtitle}</div>
    </div>
  );
}

export function AuthError({ children }: { children: ReactNode }) {
  return (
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
      {children}
    </div>
  );
}

export function Spinner() {
  return <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />;
}

export function MailNotice({ email, children }: { email: string; children?: ReactNode }) {
  return (
    <div className={`${card} items-center gap-3 py-7 text-center`}>
      <span className="flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-text">
        <svg
          width="26"
          height="26"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <rect x="3" y="5" width="18" height="14" rx="3" />
          <path d="M4 7l8 6 8-6" />
        </svg>
      </span>
      <p className="text-sm leading-relaxed text-muted">
        Enviamos um link para <strong className="font-bold break-all text-text">{email}</strong>.
        <br />
        Confira também a caixa de spam.
      </p>
      {children}
    </div>
  );
}

export function PasswordField({
  id,
  label: text,
  value,
  onChange,
  autoComplete,
  placeholder,
  action,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  placeholder: string;
  action?: ReactNode;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={field}>
      <label className={fieldLabel} htmlFor={id}>
        <span className="whitespace-nowrap">{text}</span>
        {action}
      </label>
      <div className={inputWrap}>
        <input
          className={authInput}
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          required
          minLength={8}
          maxLength={128}
          placeholder={placeholder}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          className="flex cursor-pointer rounded-md bg-transparent p-1 text-faint transition-colors hover:text-text"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          aria-pressed={visible}
        >
          <EyeIcon off={visible} />
        </button>
      </div>
    </div>
  );
}

export function EmailField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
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
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </div>
  );
}
