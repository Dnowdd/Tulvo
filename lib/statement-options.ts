import { cache } from "react";
import { getCreditCards } from "@/lib/cards";
import { getCofrinhoOptions } from "@/lib/cofrinhos";
import { getTags } from "@/lib/tags";

export interface CardOption {
  id: string;
  name: string;
  brand: string;
  last4: string | null;
}

export interface CofrinhoOption {
  id: string;
  name: string;
}

export const getStatementOptions = cache(async (userId: string) => {
  const [cards, cofrinhos, tags] = await Promise.all([
    getCreditCards(userId),
    getCofrinhoOptions(userId),
    getTags(userId),
  ]);
  return {
    cards: cards.map(({ id, name, brand, last4 }): CardOption => ({ id, name, brand, last4 })),
    cofrinhos,
    tags,
  };
});
