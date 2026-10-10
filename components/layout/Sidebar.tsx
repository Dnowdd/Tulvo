"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/Icon";
import type { SessionUser } from "@/components/layout/AppShell";
import { avatar, logo } from "@/lib/ui";

const NAV: { href: string; icon: IconName; label: string }[] = [
  { href: "/", icon: "grid", label: "Visão geral" },
  { href: "/contas", icon: "wallet", label: "Contas" },
  { href: "/cartoes", icon: "card", label: "Cartões" },
  { href: "/extrato", icon: "list", label: "Extrato" },
  { href: "/investimentos", icon: "trend", label: "Investimentos" },
  { href: "/metas", icon: "target", label: "Metas" },
  { href: "/cofrinhos", icon: "coin", label: "Cofrinhos" },
  { href: "/dividas", icon: "debt", label: "Dívidas" },
  { href: "/calculadoras", icon: "calc", label: "Calculadoras" },
  { href: "/relatorios", icon: "bars", label: "Relatórios" },
];

export function Sidebar({ user }: { user: SessionUser }) {
  const pathname = usePathname();
  return (
    <aside className="flex w-62 flex-none flex-col gap-1.25 border-r border-border bg-panel px-4 pt-6 pb-4.5 transition-colors duration-400">
      <div className="flex items-center gap-2.75 px-2 pb-5.5">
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
        <div className="min-w-0 leading-[1.15]">
          <div className="text-[14.5px] font-bold tracking-[-0.015em] whitespace-nowrap">Minhas Finanças</div>
          <div className="text-[11px] tracking-[0.02em] text-faint">Patrimônio pessoal</div>
        </div>
      </div>

      {NAV.map(({ href, icon, label }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            className={`flex w-full items-center gap-3 rounded-field px-3 py-2.25 text-left text-sm transition-colors ${
              active
                ? "bg-accent-soft font-semibold text-accent-soft-text"
                : "font-medium text-muted hover:bg-surface-hover hover:text-text"
            }`}
          >
            <Icon name={icon} size={18} sw={active ? 1.9 : 1.7} />
            {label}
          </Link>
        );
      })}

      <div className="flex-1" />

      <div className="flex cursor-pointer items-center gap-2.75 rounded-field border border-border bg-surface-2 p-2.5 transition-colors hover:bg-surface-hover">
        <div className={`${avatar} size-8 text-[13px]`}>{user.initials}</div>
        <div className="min-w-0 flex-1 leading-[1.15]">
          <div className="truncate text-[13.5px] font-semibold">{user.name}</div>
          <div className="truncate text-[11.5px] text-faint">{user.email}</div>
        </div>
        <span className="text-faint">
          <Icon name="gear" size={16} />
        </span>
      </div>
    </aside>
  );
}
