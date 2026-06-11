import type { ReactNode } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";

export interface SessionUser {
  name: string;
  email: string;
  first: string;
  initials: string;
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

export function AppShell({ user, children }: { user: { name: string; email: string }; children: ReactNode }) {
  const sessionUser = buildUser(user);
  return (
    <div className="mf-shell">
      <Sidebar user={sessionUser} />
      <div className="mf-main">
        <TopBar user={sessionUser} dateLabel={dateLabel()} />
        <div className="mf-scroll">{children}</div>
      </div>
    </div>
  );
}
