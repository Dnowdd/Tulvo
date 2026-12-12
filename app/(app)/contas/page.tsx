import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ContasView } from "@/components/views/ContasView";
import { listPluggyLinks } from "@/lib/actions/pluggy-links";
import { getAiStatus } from "@/lib/ai/client";
import { getPluggyStatus } from "@/lib/pluggy/status";
import { getBankAccountsWithSpark } from "@/lib/bank-accounts";
import { getCategories } from "@/lib/categories";
import { requireUser } from "@/lib/session";
import { getBalanceDelta30d } from "@/lib/transactions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("accounts");
  return { title: t("meta.title") };
}

export default async function ContasPage() {
  const user = await requireUser();
  const [accounts, delta30d, status] = await Promise.all([
    getBankAccountsWithSpark(user.id),
    getBalanceDelta30d(user.id),
    getPluggyStatus(user),
  ]);
  const [links, categories, ai] = status.enabled
    ? await Promise.all([listPluggyLinks(), getCategories(user.id), getAiStatus(user)])
    : [null, [], null];
  return (
    <ContasView
      accounts={accounts}
      delta30d={delta30d}
      pluggy={{
        enabled: status.enabled,
        configured: status.configured,
        links: links?.ok ? links.data : [],
        categories: categories.map(({ id, name, kind }) => ({ id, name, kind })),
        ai: ai?.available ?? false,
      }}
    />
  );
}
