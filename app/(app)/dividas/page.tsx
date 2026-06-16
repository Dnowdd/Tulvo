import type { Metadata } from "next";
import { DividasView } from "@/components/views/DividasView";
import { getBankAccounts } from "@/lib/bank-accounts";
import { getDebts } from "@/lib/debts";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Dívidas",
};

export default async function DividasPage() {
  const user = await requireUser();
  const [data, accounts] = await Promise.all([getDebts(user.id), getBankAccounts(user.id)]);
  return <DividasView data={data} accounts={accounts.map((a) => ({ id: a.id, name: a.name, bank: a.bank }))} />;
}
