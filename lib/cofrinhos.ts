import type { BoxIconName } from "@/components/ui/BoxIcon";
import { CDI_ANNUAL, type CofrinhoDTO, type CofrinhosData } from "@/lib/cofrinho-types";
import { prisma } from "@/lib/prisma";

export async function getCofrinhos(userId: string): Promise<CofrinhosData> {
  const rows = await prisma.cofrinho.findMany({
    where: { userId, archivedAt: null },
    orderBy: { createdAt: "asc" },
    include: { goal: { select: { name: true } } },
  });

  const cofrinhos = rows.map((row): CofrinhoDTO => {
    const balance = row.balance.toNumber();
    const target = row.target?.toNumber() ?? null;
    return {
      id: row.id,
      name: row.name,
      balance,
      target,
      rule: row.rule,
      icon: (row.icon as BoxIconName) ?? "coin",
      hue: row.hue,
      pct: target && target > 0 ? Math.min((balance / target) * 100, 100) : null,
      linkedGoal: row.goal?.name ?? null,
    };
  });

  const total = cofrinhos.reduce((s, c) => s + c.balance, 0);
  return { cofrinhos, total, monthlyYield: total * (CDI_ANNUAL / 12) };
}

export async function getEmergencyReserve(userId: string): Promise<number> {
  const matches = await prisma.cofrinho.findMany({
    where: { userId, archivedAt: null, OR: [{ name: { contains: "emerg", mode: "insensitive" } }, { name: { contains: "reserva", mode: "insensitive" } }] },
    select: { balance: true },
    orderBy: { balance: "desc" },
    take: 1,
  });
  return matches[0]?.balance.toNumber() ?? 0;
}

export async function getCofrinhoOptions(userId: string) {
  const rows = await prisma.cofrinho.findMany({
    where: { userId, archivedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true },
  });
  return rows;
}
