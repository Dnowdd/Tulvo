import type { ReactNode } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";
import type { CardOption, CofrinhoOption } from "@/lib/statement-options";
import type { AppNotification } from "@/lib/notifications";
import type { AccountOption, CategoryOption } from "@/lib/transactions";

export interface SessionUser {
  name: string;
  email: string;
  first: string;
  initials: string;
}

export interface ShellData {
  accounts: AccountOption[];
  categories: CategoryOption[];
  notifications: AppNotification[];
  cards: CardOption[];
  cofrinhos: CofrinhoOption[];
}

function buildUser({ name, email }: { name: string; email: string }): SessionUser {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? email.split("@")[0];
  const initials = (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : first.slice(0, 2)).toUpperCase();
  return { name, email, first, initials };
}

function dateLabel() {
  const label = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function AppShell({
  user,
  data,
  children,
}: {
  user: { name: string; email: string };
  data: ShellData;
  children: ReactNode;
}) {
  const sessionUser = buildUser(user);
  return (
    <div className="flex h-full min-h-0">
      <Sidebar user={sessionUser} />
      <div className="flex h-full min-w-0 flex-1 flex-col">
        <TopBar user={sessionUser} dateLabel={dateLabel()} data={data} />
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto [&::-webkit-scrollbar]:w-2.5 [&::-webkit-scrollbar-thumb]:rounded-lg [&::-webkit-scrollbar-thumb]:border-[3px] [&::-webkit-scrollbar-thumb]:border-solid [&::-webkit-scrollbar-thumb]:border-transparent [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-thumb]:bg-clip-padding [&::-webkit-scrollbar-thumb:hover]:bg-border-strong">
          {children}
        </div>
      </div>
    </div>
  );
}
