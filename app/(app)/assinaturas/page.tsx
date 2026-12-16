import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AssinaturasView } from "@/components/views/AssinaturasView";
import { getBankAccounts } from "@/lib/bank-accounts";
import { getCategories } from "@/lib/categories";
import { getStatementOptions } from "@/lib/statement-options";
import { requireUser } from "@/lib/session";
import { getSubscriptionRecurrences } from "@/lib/subscription-recurrence-data";
import { getSubscriptions } from "@/lib/subscriptions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("subscriptions");
  return { title: t("meta.title") };
}

export default async function AssinaturasPage() {
  const user = await requireUser();
  const [data, categories, accounts, options, recurrences] = await Promise.all([
    getSubscriptions(user.id),
    getCategories(user.id),
    getBankAccounts(user.id),
    getStatementOptions(user.id),
    getSubscriptionRecurrences(user.id),
  ]);
  return (
    <AssinaturasView
      data={data}
      recurrences={recurrences}
      categories={categories
        .filter((category) => category.kind === "DESPESA")
        .map((category) => ({ id: category.id, name: category.name, hue: category.hue }))}
      accounts={accounts.map((account) => ({ id: account.id, name: account.name, bank: account.bank }))}
      cards={options.cards}
    />
  );
}
