"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { useTheme } from "@/components/theme/ThemeProvider";
import { authClient } from "@/lib/auth-client";
import type { SessionUser } from "@/components/layout/AppShell";
import { avatar, iconBtn, search, searchInput } from "@/lib/ui";

export function TopBar({ user, dateLabel }: { user: SessionUser; dateLabel: string }) {
  const { mode, toggleMode } = useTheme();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [menuOpen]);

  const handleSignOut = async () => {
    setSigningOut(true);
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  };

  return (
    <header className="flex items-center gap-3.5 border-b border-border px-7.5 pt-5.5 pb-5">
      <div className="min-w-0">
        <div className="text-[22px] font-bold tracking-[-0.02em]">Olá, {user.first}</div>
        <div className="mt-0.5 text-[13.5px] text-muted">{dateLabel} · aqui está o seu panorama</div>
      </div>
      <div className="flex-1" />
      <label className={search}>
        <Icon name="search" size={16} />
        <input className={searchInput} placeholder="Buscar transações, contas…" />
      </label>
      <button className="inline-flex h-10 cursor-pointer items-center gap-1.75 whitespace-nowrap rounded-[22px] bg-accent pr-4 pl-3.25 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:shadow-[0_4px_14px_-4px_var(--accent)] hover:brightness-[1.07] active:scale-[0.96]">
        <Icon name="plus" size={17} sw={2.1} />
        Adicionar
      </button>
      <button className={iconBtn} onClick={toggleMode} title={mode === "dark" ? "Tema claro" : "Tema escuro"}>
        <Icon name={mode === "dark" ? "sun" : "moon"} size={18} />
      </button>
      <button className={iconBtn}>
        <Icon name="bell" size={18} />
        <span className="absolute top-2.25 right-2.25 size-1.75 rounded-full border-2 border-surface bg-accent" />
      </button>
      <div ref={menuRef} className="relative">
        <button
          className="flex h-10 cursor-pointer items-center gap-2 rounded-[22px] border border-border bg-surface pr-1.5 pl-2 transition-colors hover:bg-surface-hover"
          onClick={() => setMenuOpen((v) => !v)}
        >
          <div className={`${avatar} size-7 text-xs`}>{user.initials}</div>
          <span className={`text-faint transition-transform ${menuOpen ? "rotate-90" : ""}`}>
            <Icon name="chevron" size={13} sw={2} />
          </span>
        </button>
        {menuOpen && (
          <div className="absolute top-[calc(100%+8px)] right-0 z-30 w-62 rounded-field border border-border bg-surface p-1.5 shadow-popover motion-safe:animate-fade">
            <div className="mb-1.5 flex items-center gap-2.75 border-b border-border p-2.5">
              <div className={`${avatar} size-9 text-sm`}>{user.initials}</div>
              <div className="min-w-0 leading-tight">
                <div className="truncate text-[13.5px] font-bold">{user.name}</div>
                <div className="truncate text-xs text-faint">{user.email}</div>
              </div>
            </div>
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
    </header>
  );
}
