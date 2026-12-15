import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { InvestimentosView } from "@/components/views/InvestimentosView";
import { getBankAccounts } from "@/lib/bank-accounts";
import { getPortfolio } from "@/lib/investments";
import { getPluggyStatus } from "@/lib/pluggy/status";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("investments");
  return { title: t("meta.title") };
}

export default async function InvestimentosPage() {
  const user = await requireUser();
  const [portfolio, accounts, pluggy] = await Promise.all([
    getPortfolio(user.id),
    getBankAccounts(user.id),
    getPluggyStatus(user),
  ]);
  return (
    <InvestimentosView
      portfolio={portfolio}
      pluggyEnabled={pluggy.enabled}
      accounts={accounts.map((a) => ({ id: a.id, name: a.name, bank: a.bank }))}
    />
  );
}
