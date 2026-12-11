"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { TransactionModal } from "@/components/extrato/TransactionModal";
import { useTheme } from "@/components/theme/ThemeProvider";
import { authClient } from "@/lib/auth-client";
import type { SessionUser, ShellData } from "@/components/layout/AppShell";
import { searchEntities } from "@/lib/actions/search";
import type { SearchResult } from "@/lib/search-types";
import { avatar, iconBtn, search, searchInput } from "@/lib/ui";

export function TopBar({ user, dateLabel, data }: { user: SessionUser; dateLabel: string; data: ShellData }) {
  const { mode, toggleMode } = useTheme();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const reqId = useRef(0);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t)) setMenuOpen(false);
      if (!bellRef.current?.contains(t)) setBellOpen(false);
      if (!searchRef.current?.contains(t)) setSearchOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const id = ++reqId.current;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const found = await searchEntities(q);
        if (active && reqId.current === id) setResults(found);
      } finally {
        if (active && reqId.current === id) setSearching(false);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const handleSignOut = async () => {
    setSigningOut(true);
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  };

  const goTo = (href: string) => {
    setSearchOpen(false);
    setQuery("");
    router.push(href);
  };

  const openNotification = (href: string) => {
    setBellOpen(false);
    router.push(href);
  };

  const notifications = data.notifications;

  return (
    <header className="relative flex flex-wrap items-center gap-2 border-b border-border px-3 py-3 lg:flex-nowrap lg:gap-3.5 lg:px-7.5 lg:pt-5.5 lg:pb-5">
      <div className="min-w-0 basis-full lg:basis-auto">
        <div className="text-[22px] font-bold tracking-[-0.02em]">Olá, {user.first}</div>
        <div className="mt-0.5 text-[13.5px] text-muted">{dateLabel} · aqui está o seu panorama</div>
      </div>
      <div className="hidden flex-1 lg:block" />

      <div ref={searchRef} className="relative w-full lg:w-auto">
        <label className={search + " max-lg:w-full"}>
          <Icon name="search" size={16} />
          <input
            className={searchInput}
            placeholder="Buscar transações, contas…"
            value={query}
            onChange={(e) => {
              const value = e.target.value;
              setQuery(value);
              setSearchOpen(true);
              if (value.trim().length >= 2) setSearching(true);
            }}
            onFocus={() => setSearchOpen(true)}
          />
        </label>
        {searchOpen && query.trim().length >= 2 && (
          <div className="absolute top-[calc(100%+8px)] right-0 z-30 max-h-96 w-full overflow-y-auto rounded-field border border-border bg-surface p-1.5 shadow-popover motion-safe:animate-fade lg:w-86">
            {searching && results.length === 0 ? (
              <div className="px-3 py-6 text-center text-[13px] text-faint">Buscando…</div>
            ) : results.length === 0 ? (
              <div className="px-3 py-6 text-center text-[13px] text-faint">
                Nada encontrado para &ldquo;{query.trim()}&rdquo;
              </div>
            ) : (
              results.map((r) => (
                <button
                  key={r.id}
                  className="flex w-full cursor-pointer items-center gap-2.75 rounded-lg px-2.5 py-2.25 text-left transition-colors hover:bg-surface-hover"
                  onClick={() => goTo(r.href)}
                >
                  <span className="flex size-8 flex-none items-center justify-center rounded-[9px] border border-border bg-surface-2 text-muted">
                    <Icon name={r.icon} size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold text-text">{r.title}</span>
                    <span className="block truncate text-[11.5px] text-faint">{r.sub}</span>
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <button
        className="inline-flex size-10 cursor-pointer items-center justify-center gap-1.75 rounded-[22px] bg-accent text-[13.5px] font-semibold whitespace-nowrap text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:shadow-[0_4px_14px_-4px_var(--accent)] hover:brightness-[1.07] active:scale-[0.96] lg:w-auto lg:pr-4 lg:pl-3.25"
        onClick={() => setAddOpen(true)}
      >
        <Icon name="plus" size={17} sw={2.1} />
        <span className="sr-only lg:not-sr-only">Adicionar</span>
      </button>

      <button className={iconBtn} onClick={toggleMode} title={mode === "dark" ? "Tema claro" : "Tema escuro"}>
        <Icon name={mode === "dark" ? "sun" : "moon"} size={18} />
      </button>

      <div ref={bellRef} className="lg:relative">
        <button className={iconBtn} onClick={() => setBellOpen((v) => !v)} title="Notificações">
          <Icon name="bell" size={18} />
          {notifications.length > 0 && (
            <span className="absolute top-2.25 right-2.25 size-1.75 rounded-full border-2 border-surface bg-accent" />
          )}
        </button>
        {bellOpen && (
          <div className="absolute top-[calc(100%+8px)] right-3 z-30 w-82 max-w-[calc(100%-1.5rem)] rounded-field border border-border bg-surface p-1.5 shadow-popover motion-safe:animate-fade lg:right-0 lg:max-w-none">
            <div className="px-2.5 py-2 text-[12px] font-bold tracking-[0.04em] text-faint uppercase">Notificações</div>
            {notifications.length === 0 ? (
              <div className="px-3 py-6 text-center text-[13px] text-faint">Tudo em dia por aqui ✨</div>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  className="flex w-full cursor-pointer items-center gap-2.75 rounded-lg px-2.5 py-2.25 text-left transition-colors hover:bg-surface-hover"
                  onClick={() => openNotification(n.href)}
                >
                  <span
                    className={`flex size-8 flex-none items-center justify-center rounded-[9px] ${n.tone === "pos" ? "bg-pos-soft text-pos" : "bg-accent-soft text-accent-soft-text"}`}
                  >
                    <Icon name={n.icon} size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold text-text">{n.title}</span>
                    <span className="block truncate text-[11.5px] text-faint">{n.sub}</span>
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div ref={menuRef} className="lg:relative">
        <button
          aria-label="Conta do usuário"
          className="flex size-10 cursor-pointer items-center justify-center gap-2 rounded-[22px] border border-border bg-surface transition-colors hover:bg-surface-hover lg:w-auto lg:pr-1.5 lg:pl-2"
          onClick={() => setMenuOpen((v) => !v)}
        >
          <div className={`${avatar} size-7 text-xs`}>{user.initials}</div>
          <span className={`hidden text-faint transition-transform lg:block ${menuOpen ? "rotate-90" : ""}`}>
            <Icon name="chevron" size={13} sw={2} />
          </span>
        </button>
        {menuOpen && (
          <div className="absolute top-[calc(100%+8px)] right-3 z-30 w-62 max-w-[calc(100%-1.5rem)] rounded-field border border-border bg-surface p-1.5 shadow-popover motion-safe:animate-fade lg:right-0 lg:max-w-none">
            <div className="mb-1.5 flex items-center gap-2.75 border-b border-border p-2.5">
              <div className={`${avatar} size-9 text-sm`}>{user.initials}</div>
              <div className="min-w-0 leading-tight">
                <div className="truncate text-[13.5px] font-bold">{user.name}</div>
                <div className="truncate text-xs text-faint">{user.email}</div>
              </div>
            </div>
            <Link
              href="/conta"
              onClick={() => setMenuOpen(false)}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.25 text-[13.5px] font-semibold text-text transition-colors hover:bg-surface-hover"
            >
              <Icon name="gear" size={15} sw={1.9} />
              Minha conta
            </Link>
            <button
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2.25 text-[13.5px] font-semibold text-neg transition-colors hover:bg-neg-soft disabled:cursor-default disabled:opacity-60"
              onClick={handleSignOut}
              disabled={signingOut}
            >
              <Icon name="arrow" size={15} sw={1.9} />
              {signingOut ? "Saindo…" : "Sair da conta"}
            </button>
          </div>
        )}
      </div>

      {addOpen && (
        <TransactionModal
          accounts={data.accounts}
          categories={data.categories}
          cards={data.cards}
          cofrinhos={data.cofrinhos}
          onClose={() => setAddOpen(false)}
        />
      )}
    </header>
  );
}
