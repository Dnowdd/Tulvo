import type { Metadata } from "next";
import { InvestimentosView } from "@/components/views/InvestimentosView";
import { getBankAccounts } from "@/lib/bank-accounts";
import { getPortfolio } from "@/lib/investments";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Investimentos",
};

export default async function InvestimentosPage() {
  const user = await requireUser();
  const [portfolio, accounts] = await Promise.all([getPortfolio(user.id), getBankAccounts(user.id)]);
  return (
    <InvestimentosView
      portfolio={portfolio}
      accounts={accounts.map((a) => ({ id: a.id, name: a.name, bank: a.bank }))}
    />
  );
}
