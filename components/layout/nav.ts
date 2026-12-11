import type { IconName } from "@/components/ui/Icon";

export interface NavItem {
  href: string;
  icon: IconName;
  label: string;
}

export const NAV: NavItem[] = [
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

export function isActive(pathname: string, href: string) {
  return pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
}
