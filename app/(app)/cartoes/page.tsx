import type { Metadata } from "next";
import { CartoesView } from "@/components/views/CartoesView";
import { getBankAccounts } from "@/lib/bank-accounts";
import { getCreditCards } from "@/lib/cards";
import { getCategories } from "@/lib/categories";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Cartões",
};

export default async function CartoesPage() {
  const user = await requireUser();
  const [cards, accounts, categories] = await Promise.all([
    getCreditCards(user.id),
    getBankAccounts(user.id),
    getCategories(user.id),
  ]);

  return (
    <CartoesView
      cards={cards}
      accounts={accounts.map((a) => ({ id: a.id, name: a.name, bank: a.bank }))}
      categories={categories.map((c) => ({ id: c.id, name: c.name, hue: c.hue, kind: c.kind }))}
      userName={user.name}
    />
  );
}
