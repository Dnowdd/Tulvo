import type { ReactNode } from "react";
import { getStatementOptions } from "@/lib/statement-options";
import { requireUser } from "@/lib/session";
import { AppShell } from "@/components/layout/AppShell";
import { getBankAccounts } from "@/lib/bank-accounts";
import { getCategories } from "@/lib/categories";
import { getNotifications } from "@/lib/notifications";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const [accounts, categories, notifications, options] = await Promise.all([
    getBankAccounts(user.id),
    getCategories(user.id),
    getNotifications(user.id),
    getStatementOptions(user.id),
  ]);

  const data = {
    accounts: accounts.map((a) => ({ id: a.id, name: a.name, bank: a.bank })),
    categories: categories.map((c) => ({ id: c.id, name: c.name, hue: c.hue, kind: c.kind })),
    notifications,
    ...options,
  };

  return (
    <AppShell user={{ name: user.name, email: user.email }} data={data}>
      {children}
    </AppShell>
  );
}
