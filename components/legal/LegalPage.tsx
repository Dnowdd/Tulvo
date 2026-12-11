import type { ReactNode } from "react";
import Link from "next/link";
import { logo } from "@/lib/ui";

export function contactEmail() {
  const email = process.env.CONTACT_EMAIL;
  if (!email && process.env.NODE_ENV === "production") throw new Error("CONTACT_EMAIL não configurado.");
  return email ?? "contato@exemplo.com";
}

export function LegalPage({ title, updatedAt, children }: { title: string; updatedAt: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-6 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className={logo}>
              <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
                <path
                  d="M4 13.5l4-5 3.5 3L16 5.5"
                  fill="none"
                  stroke="var(--accent-text)"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="text-[14.5px] font-bold tracking-[-0.015em] text-text">Minhas Finanças</span>
          </Link>
          <nav className="flex gap-4 text-[13px] font-semibold text-muted">
            <Link href="/termos" className="hover:text-text">
              Termos
            </Link>
            <Link href="/privacidade" className="hover:text-text">
              Privacidade
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="text-3xl font-extrabold tracking-[-0.03em] text-text">{title}</h1>
        <p className="mt-2 text-sm text-faint">Última atualização: {updatedAt}</p>
        <div className="mt-10 flex flex-col gap-8 text-[15px] leading-relaxed text-muted [&_a]:font-semibold [&_a]:text-accent-soft-text [&_a]:underline [&_h2]:mb-2.5 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-text [&_li]:mt-1.5 [&_strong]:text-text [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
      </main>
    </div>
  );
}

export function Contact() {
  const email = contactEmail();
  return <a href={`mailto:${email}`}>{email}</a>;
}
