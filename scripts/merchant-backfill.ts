import type { PrismaClient } from "../lib/generated/prisma/client";
import { guessMerchant, type MerchantCandidate } from "../lib/merchants/match";

export async function backfillMerchants(prisma: PrismaClient, userId?: string) {
  const catalog = await prisma.merchant.findMany({
    where: { userId: null },
    select: { id: true, name: true, aliases: true },
  });
  const users = userId ? [{ id: userId }] : await prisma.user.findMany({ select: { id: true } });
  let updated = 0;
  for (const user of users) {
    const own = await prisma.merchant.findMany({
      where: { userId: user.id },
      select: { id: true, name: true, aliases: true },
    });
    const candidates: MerchantCandidate[] = [...own, ...catalog].map((m) => ({
      id: m.id,
      name: m.name,
      aliases: m.aliases.length ? m.aliases : [m.name],
    }));
    const groups = new Map<string, { tx: string[]; card: string[]; sub: string[] }>();
    const add = (merchantId: string, kind: "tx" | "card" | "sub", id: string) => {
      const group = groups.get(merchantId) ?? { tx: [], card: [], sub: [] };
      group[kind].push(id);
      groups.set(merchantId, group);
    };
    const [txs, cards, subs] = await Promise.all([
      prisma.transaction.findMany({
        where: { userId: user.id, merchantId: null, kind: { not: "MOVIMENTACAO" } },
        select: { id: true, description: true },
      }),
      prisma.cardExpense.findMany({
        where: { userId: user.id, merchantId: null },
        select: { id: true, description: true },
      }),
      prisma.subscription.findMany({ where: { userId: user.id, merchantId: null }, select: { id: true, name: true } }),
    ]);
    for (const row of txs) {
      const hit = guessMerchant(row.description, candidates);
      if (hit) add(hit.id, "tx", row.id);
    }
    for (const row of cards) {
      const hit = guessMerchant(row.description, candidates);
      if (hit) add(hit.id, "card", row.id);
    }
    for (const row of subs) {
      const hit = guessMerchant(row.name, candidates);
      if (hit) add(hit.id, "sub", row.id);
    }
    for (const [merchantId, group] of groups) {
      if (group.tx.length)
        updated += (await prisma.transaction.updateMany({ where: { id: { in: group.tx } }, data: { merchantId } }))
          .count;
      if (group.card.length)
        updated += (await prisma.cardExpense.updateMany({ where: { id: { in: group.card } }, data: { merchantId } }))
          .count;
      if (group.sub.length)
        updated += (await prisma.subscription.updateMany({ where: { id: { in: group.sub } }, data: { merchantId } }))
          .count;
    }
  }
  return updated;
}
