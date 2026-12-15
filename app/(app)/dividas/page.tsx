import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { DividasView } from "@/components/views/DividasView";
import { getBankAccounts } from "@/lib/bank-accounts";
import { getDebts } from "@/lib/debts";
import { getPluggyStatus } from "@/lib/pluggy/status";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("debts");
  return { title: t("meta.title") };
}

export default async function DividasPage() {
  const user = await requireUser();
  const [data, accounts, pluggy] = await Promise.all([
    getDebts(user.id),
    getBankAccounts(user.id),
    getPluggyStatus(user),
  ]);
  return (
    <DividasView
      data={data}
      pluggyEnabled={pluggy.enabled}
      accounts={accounts.map((a) => ({ id: a.id, name: a.name, bank: a.bank }))}
    />
  );
}
