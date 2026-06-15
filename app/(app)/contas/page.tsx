import type { Metadata } from "next";
import { ContasView } from "@/components/views/ContasView";
import { getBankAccountsWithSpark } from "@/lib/bank-accounts";
import { requireUser } from "@/lib/session";
import { getBalanceDelta30d } from "@/lib/transactions";

export const metadata: Metadata = {
  title: "Contas",
};

export default async function ContasPage() {
  const user = await requireUser();
  const [accounts, delta30d] = await Promise.all([getBankAccountsWithSpark(user.id), getBalanceDelta30d(user.id)]);
  return <ContasView accounts={accounts} delta30d={delta30d} />;
}
