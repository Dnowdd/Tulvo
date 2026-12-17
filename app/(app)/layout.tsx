import type { ReactNode } from "react";
import { getAiStatus } from "@/lib/ai/client";
import { getStatementOptions } from "@/lib/statement-options";
import { requireUser } from "@/lib/session";
import { PluggyAutoSync } from "@/components/pluggy/PluggyAutoSync";
import { getPluggyStatus } from "@/lib/pluggy/status";
import { AppShell } from "@/components/layout/AppShell";
import { getBankAccounts } from "@/lib/bank-accounts";
import { getCategories } from "@/lib/categories";
import { getNotifications } from "@/lib/notifications";
import { materializeRecurring } from "@/lib/bills";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  await materializeRecurring(user.id);
  const [accounts, categories, notifications, options, ai, pluggy] = await Promise.all([
    getBankAccounts(user.id),
    getCategories(user.id),
    getNotifications(user.id),
    getStatementOptions(user.id),
    getAiStatus(user),
    getPluggyStatus(user),
  ]);

  const data = {
    accounts: accounts.map((a) => ({ id: a.id, name: a.name, bank: a.bank })),
    categories: categories.map((c) => ({ id: c.id, name: c.name, hue: c.hue, kind: c.kind })),
    notifications,
    ai,
    ...options,
  };

  return (
    <AppShell user={{ name: user.name, email: user.email }} data={data}>
      {pluggy.configured && <PluggyAutoSync />}
      {children}
    </AppShell>
  );
}
