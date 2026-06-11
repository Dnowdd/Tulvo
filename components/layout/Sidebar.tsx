"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/Icon";
import type { SessionUser } from "@/components/layout/AppShell";

const NAV: { href: string; icon: IconName; label: string }[] = [
  { href: "/", icon: "grid", label: "Visão geral" },
  { href: "/contas", icon: "wallet", label: "Contas" },
  { href: "/cartoes", icon: "card", label: "Cartões" },
  { href: "/extrato", icon: "list", label: "Extrato" },
  { href: "/investimentos", icon: "trend", label: "Investimentos" },
  { href: "/metas", icon: "target", label: "Metas" },
  { href: "/cofrinhos", icon: "coin", label: "Cofrinhos" },
  { href: "/calculadoras", icon: "calc", label: "Calculadoras" },
  { href: "/relatorios", icon: "bars", label: "Relatórios" },
];

export function Sidebar({ user }: { user: SessionUser }) {
  const pathname = usePathname();
  return (
    <aside className="mf-sidebar">
      <div className="mf-brand">
        <div className="mf-logo">
          <svg width="18" height="18" viewBox="0 0 20 20">
            <path d="M4 13.5l4-5 3.5 3L16 5.5" fill="none" stroke="var(--accent-text)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <div style={{ lineHeight: 1.15, minWidth: 0 }}>
          <div style={{ fontSize: 14.5, fontWeight: 700, letterSpacing: "-0.015em", whiteSpace: "nowrap" }}>Minhas Finanças</div>
          <div style={{ fontSize: 11, color: "var(--faint)", letterSpacing: "0.02em" }}>Patrimônio pessoal</div>
        </div>
      </div>

      {NAV.map(({ href, icon, label }) => {
        const active = pathname === href;
        return (
          <Link key={href} href={href} className={`mf-nav-item${active ? " active" : ""}`}>
            <Icon name={icon} size={18} sw={active ? 1.9 : 1.7} />
            {label}
          </Link>
        );
      })}

      <div style={{ flex: 1 }} />

      <div className="mf-profile">
        <div className="mf-av" style={{ width: 32, height: 32, fontSize: 13 }}>{user.initials}</div>
        <div style={{ lineHeight: 1.15, minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{user.name}</div>
          <div style={{ fontSize: 11.5, color: "var(--faint)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{user.email}</div>
        </div>
        <span style={{ color: "var(--faint)" }}>
          <Icon name="gear" size={16} />
        </span>
      </div>
    </aside>
  );
}
