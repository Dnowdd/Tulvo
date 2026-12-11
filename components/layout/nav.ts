import type { IconName } from "@/components/ui/Icon";

export interface NavItem {
  href: string;
  icon: IconName;
  label: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Dia a dia",
    items: [
      { href: "/", icon: "grid", label: "Visão geral" },
      { href: "/extrato", icon: "list", label: "Extrato" },
      { href: "/contas", icon: "wallet", label: "Contas" },
      { href: "/cartoes", icon: "card", label: "Cartões" },
      { href: "/assinaturas", icon: "repeat", label: "Assinaturas" },
    ],
  },
  {
    label: "Patrimônio",
    items: [
      { href: "/investimentos", icon: "trend", label: "Investimentos" },
      { href: "/metas", icon: "target", label: "Metas" },
      { href: "/cofrinhos", icon: "coin", label: "Cofrinhos" },
      { href: "/dividas", icon: "debt", label: "Dívidas" },
    ],
  },
  {
    label: "Ferramentas",
    items: [
      { href: "/relatorios", icon: "bars", label: "Relatórios" },
      { href: "/calculadoras", icon: "calc", label: "Calculadoras" },
    ],
  },
];

export const NAV: NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

export function isActive(pathname: string, href: string) {
  return pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
}
