"use server";

import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { dayLabel } from "@/lib/dates";
import { fmt0 } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import type { SearchResult } from "@/lib/search-types";
import { requireUser } from "@/lib/session";

export async function searchEntities(query: string): Promise<SearchResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const user = await requireUser();
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("shell.search");
  const like = { contains: q, mode: "insensitive" as const };

  const [tags, txs, accounts, cards] = await Promise.all([
    prisma.tag.findMany({
      where: { userId: user.id, name: like },
      orderBy: { name: "asc" },
      take: 3,
      select: { id: true, name: true, _count: { select: { transactions: true, cardExpenses: true } } },
    }),
    prisma.transaction.findMany({
      where: { userId: user.id, description: like },
      orderBy: { date: "desc" },
      take: 5,
      include: { account: { select: { name: true } } },
    }),
    prisma.bankAccount.findMany({
      where: { userId: user.id, archivedAt: null, OR: [{ name: like }, { bank: like }] },
      orderBy: { createdAt: "asc" },
      take: 3,
    }),
    prisma.creditCard.findMany({
      where: { userId: user.id, archivedAt: null, OR: [{ name: like }, { brand: like }] },
      orderBy: { createdAt: "asc" },
      take: 3,
    }),
  ]);

  const results: SearchResult[] = [];

  for (const tag of tags) {
    results.push({
      id: `tag-${tag.id}`,
      icon: "tag",
      title: `#${tag.name}`,
      sub: t("tag", { count: tag._count.transactions + tag._count.cardExpenses }),
      href: `/extrato?tag=${encodeURIComponent(tag.id)}&cartao=1`,
    });
  }

  for (const tx of txs) {
    results.push({
      id: `tx-${tx.id}`,
      icon: "list",
      title: tx.description,
      sub: `${dayLabel(tx.date, locale)} · ${tx.account.name} · ${fmt0(tx.amount.toNumber())}`,
      href: `/extrato?q=${encodeURIComponent(tx.description)}`,
    });
  }
  for (const account of accounts) {
    results.push({
      id: `acc-${account.id}`,
      icon: "wallet",
      title: account.name,
      sub: t("account", { bank: account.bank }),
      href: "/contas",
    });
  }
  for (const card of cards) {
    results.push({
      id: `card-${card.id}`,
      icon: "card",
      title: card.name,
      sub: t("card", { brand: card.brand }),
      href: "/cartoes",
    });
  }

  return results;
}
