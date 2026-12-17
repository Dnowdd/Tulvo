import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { CartoesView } from "@/components/views/CartoesView";
import { listPluggyLinks } from "@/lib/actions/pluggy-links";
import { getPluggyStatus } from "@/lib/pluggy/status";
import { getBankAccounts } from "@/lib/bank-accounts";
import { getCreditCards } from "@/lib/cards";
import { getCategories } from "@/lib/categories";
import { requireUser } from "@/lib/session";
import { getTags } from "@/lib/tags";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cards");
  return { title: t("meta.title") };
}

export default async function CartoesPage() {
  const user = await requireUser();
  const locale = await getLocale();
  const [cards, accounts, categories, tags, status] = await Promise.all([
    getCreditCards(user.id, locale),
    getBankAccounts(user.id),
    getCategories(user.id),
    getTags(user.id),
    getPluggyStatus(user),
  ]);

  const links = status.enabled ? await listPluggyLinks() : null;

  return (
    <CartoesView
      cards={cards}
      accounts={accounts.map((a) => ({ id: a.id, name: a.name, bank: a.bank }))}
      categories={categories.map((c) => ({ id: c.id, name: c.name, hue: c.hue, kind: c.kind }))}
      tags={tags.map(({ id, name, hue }) => ({ id, name, hue }))}
      pluggy={{ enabled: status.enabled, configured: status.configured, links: links?.ok ? links.data : [] }}
    />
  );
}
