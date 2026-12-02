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
  { href: "/assinaturas", icon: "repeat", label: "Assinaturas" },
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
    <aside className="flex w-14 flex-none flex-col gap-1.25 overflow-y-auto border-r border-border bg-panel px-2 pt-4 pb-4.5 transition-colors duration-400 lg:w-62 lg:px-4 lg:pt-6">
      <div className="flex items-center justify-center gap-2.75 pb-5.5 lg:justify-start lg:px-2">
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
        <div className="hidden min-w-0 leading-[1.15] lg:block">
          <div className="text-[14.5px] font-bold tracking-[-0.015em] whitespace-nowrap">Minhas Finanças</div>
          <div className="text-[11px] tracking-[0.02em] text-faint">Patrimônio pessoal</div>
        </div>
      </div>

      {NAV.map(({ href, icon, label }) => {
        const active = pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
        return (
          <Link
            key={href}
            href={href}
            title={label}
            aria-current={pathname === href ? "page" : active ? "location" : undefined}
            className={`flex w-full flex-none items-center justify-center gap-3 rounded-field px-2 py-2.25 text-left text-sm transition-colors lg:justify-start lg:px-3 ${
              active
                ? "bg-accent-soft font-semibold text-accent-soft-text"
                : "font-medium text-muted hover:bg-surface-hover hover:text-text"
            }`}
          >
            <Icon name={icon} size={18} sw={active ? 1.9 : 1.7} />
            <span className="sr-only lg:not-sr-only">{label}</span>
          </Link>
        );
      })}

      <div className="flex-1" />

      <div className="hidden cursor-pointer items-center gap-2.75 rounded-field border border-border bg-surface-2 p-2.5 transition-colors hover:bg-surface-hover lg:flex">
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
