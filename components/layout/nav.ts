import type { IconName } from "@/components/ui/Icon";

export type NavItemKey =
  | "overview"
  | "statement"
  | "accounts"
  | "cards"
  | "subscriptions"
  | "bills"
  | "budgets"
  | "investments"
  | "goals"
  | "savingsBoxes"
  | "debts"
  | "reports"
  | "incomeTax"
  | "calculators";

export type NavGroupKey = "daily" | "wealth" | "tools";

export interface NavItem {
  href: string;
  icon: IconName;
  key: NavItemKey;
}

export interface NavGroup {
  key: NavGroupKey;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    key: "daily",
    items: [
      { href: "/", icon: "grid", key: "overview" },
      { href: "/extrato", icon: "list", key: "statement" },
      { href: "/contas", icon: "wallet", key: "accounts" },
      { href: "/cartoes", icon: "card", key: "cards" },
      { href: "/assinaturas", icon: "repeat", key: "subscriptions" },
      { href: "/contas-a-pagar", icon: "calendar", key: "bills" },
      { href: "/orcamentos", icon: "gauge", key: "budgets" },
    ],
  },
  {
    key: "wealth",
    items: [
      { href: "/investimentos", icon: "trend", key: "investments" },
      { href: "/metas", icon: "target", key: "goals" },
      { href: "/cofrinhos", icon: "coin", key: "savingsBoxes" },
      { href: "/dividas", icon: "debt", key: "debts" },
    ],
  },
  {
    key: "tools",
    items: [
      { href: "/relatorios", icon: "bars", key: "reports" },
      { href: "/imposto-de-renda", icon: "landmark", key: "incomeTax" },
      { href: "/calculadoras", icon: "calc", key: "calculators" },
    ],
  },
];

export const NAV: NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

export function isActive(pathname: string, href: string) {
  return pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
}
