import type { ReactNode } from "react";
import { requireUser } from "@/lib/session";
import { AppShell } from "@/components/layout/AppShell";
import { getBankAccounts } from "@/lib/bank-accounts";
import { getCategories } from "@/lib/categories";
import { getNotifications } from "@/lib/notifications";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const [accounts, categories, notifications] = await Promise.all([
    getBankAccounts(user.id),
    getCategories(user.id),
    getNotifications(user.id),
  ]);

  const data = {
    accounts: accounts.map((a) => ({ id: a.id, name: a.name, bank: a.bank })),
    categories: categories.map((c) => ({ id: c.id, name: c.name, hue: c.hue, kind: c.kind })),
    notifications,
  };

  return (
    <AppShell user={{ name: user.name, email: user.email }} data={data}>
      {children}
    </AppShell>
  );
}
