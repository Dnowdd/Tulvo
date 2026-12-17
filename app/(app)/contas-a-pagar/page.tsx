import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ContasAPagarView } from "@/components/views/ContasAPagarView";
import { getBankAccounts } from "@/lib/bank-accounts";
import { BILLS_HORIZON_DAYS, getBills } from "@/lib/bills";
import { getCategories } from "@/lib/categories";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("bills");
  return { title: t("meta.title") };
}

export default async function ContasAPagarPage() {
  const user = await requireUser();
  const [data, accounts, categories] = await Promise.all([
    getBills(user.id),
    getBankAccounts(user.id),
    getCategories(user.id),
  ]);
  return (
    <ContasAPagarView
      data={data}
      horizonDays={BILLS_HORIZON_DAYS}
      accounts={accounts.map((account) => ({ id: account.id, name: account.name, bank: account.bank }))}
      categories={categories.map((category) => ({
        id: category.id,
        name: category.name,
        hue: category.hue,
        kind: category.kind,
      }))}
    />
  );
}
