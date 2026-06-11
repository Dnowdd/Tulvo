"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { useTheme } from "@/components/theme/ThemeProvider";
import { authClient } from "@/lib/auth-client";
import type { SessionUser } from "@/components/layout/AppShell";

export function TopBar({ user, dateLabel }: { user: SessionUser; dateLabel: string }) {
  const { mode, toggleMode } = useTheme();
  const router = useRouter();
  const [focused, setFocused] = useState(false);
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
    <header className="mf-topbar">
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>Olá, {user.first}</div>
        <div style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 2 }}>{dateLabel} · aqui está o seu panorama</div>
      </div>
      <div style={{ flex: 1 }} />
      <label className={`mf-search${focused ? " foc" : ""}`}>
        <Icon name="search" size={16} />
        <input placeholder="Buscar transações, contas…" onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
      </label>
      <button className="mf-primary">
        <Icon name="plus" size={17} sw={2.1} />
        Adicionar
      </button>
      <button className="mf-iconbtn" onClick={toggleMode} title={mode === "dark" ? "Tema claro" : "Tema escuro"}>
        <Icon name={mode === "dark" ? "sun" : "moon"} size={18} />
      </button>
      <button className="mf-iconbtn">
        <Icon name="bell" size={18} />
        <span style={{ position: "absolute", top: 9, right: 9, width: 7, height: 7, borderRadius: "50%", background: "var(--accent)", border: "2px solid var(--surface)" }} />
      </button>
      <div ref={menuRef} style={{ position: "relative" }}>
        <button className="mf-pill" onClick={() => setMenuOpen((v) => !v)}>
          <div className="mf-av" style={{ width: 28, height: 28, fontSize: 12 }}>{user.initials}</div>
          <span style={{ color: "var(--faint)", transform: menuOpen ? "rotate(90deg)" : "none", transition: "transform 0.16s" }}>
            <Icon name="chevron" size={13} sw={2} />
          </span>
        </button>
        {menuOpen && (
          <div className="mf-menu mf-fade">
            <div className="mf-menu-head">
              <div className="mf-av" style={{ width: 36, height: 36, fontSize: 14 }}>{user.initials}</div>
              <div style={{ lineHeight: 1.25, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{user.name}</div>
                <div style={{ fontSize: 12, color: "var(--faint)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{user.email}</div>
              </div>
            </div>
            <button className="mf-menu-item" onClick={handleSignOut} disabled={signingOut}>
              <Icon name="arrow" size={15} sw={1.9} />
              {signingOut ? "Saindo…" : "Sair da conta"}
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
