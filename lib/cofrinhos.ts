import { getTranslations } from "next-intl/server";
import type { BoxIconName } from "@/components/ui/BoxIcon";
import {
  cofrinhoMovementDelta,
  type CofrinhoDTO,
  type CofrinhoMovementDTO,
  type CofrinhosData,
} from "@/lib/cofrinho-types";
import { isoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

export async function getCofrinhos(userId: string): Promise<CofrinhosData> {
  const [rows, summaries] = await prisma.$transaction(
    async (tx) => {
      const rows = await tx.cofrinho.findMany({
        where: { userId, archivedAt: null },
        orderBy: { createdAt: "asc" },
        include: { goal: { select: { name: true } } },
      });

      const summaries = await tx.cofrinhoMovement.groupBy({
        by: ["cofrinhoId", "kind"],
        where: { cofrinho: { userId, archivedAt: null } },
        _sum: { amount: true },
        _count: { _all: true },
      });
      return [rows, summaries] as const;
    },
    { isolationLevel: "RepeatableRead" },
  );
  const totals = new Map<string, { recordedYield: number; movementCount: number }>();
  for (const summary of summaries) {
    const total = totals.get(summary.cofrinhoId) ?? { recordedYield: 0, movementCount: 0 };
    total.movementCount += summary._count._all;
    if (summary.kind === "RENDIMENTO") total.recordedYield += summary._sum.amount?.toNumber() ?? 0;
    totals.set(summary.cofrinhoId, total);
  }

  const cofrinhos = rows.map((row): CofrinhoDTO => {
    const balance = row.balance.toNumber();
    const target = row.target?.toNumber() ?? null;
    return {
      id: row.id,
      name: row.name,
      balance,
      grossBalance: Math.round((balance + row.grossOffset.toNumber()) * 100) / 100,
      target,
      rule: row.rule,
      icon: (row.icon as BoxIconName) ?? "coin",
      hue: row.hue,
      pct: target && target > 0 ? Math.min((balance / target) * 100, 100) : null,
      linkedGoal: row.goal?.name ?? null,
      recordedYield: totals.get(row.id)?.recordedYield ?? 0,
      movementCount: totals.get(row.id)?.movementCount ?? 0,
    };
  });

  const total = cofrinhos.reduce((s, c) => s + c.balance, 0);
  const grossTotal = cofrinhos.reduce((s, c) => s + c.grossBalance, 0);
  return { cofrinhos, total, grossTotal, recordedYield: cofrinhos.reduce((sum, row) => sum + row.recordedYield, 0) };
}

export async function getEmergencyReserve(userId: string): Promise<number> {
  const matches = await prisma.cofrinho.findMany({
    where: {
      userId,
      archivedAt: null,
      OR: [
        { name: { contains: "emerg", mode: "insensitive" } },
        { name: { contains: "reserva", mode: "insensitive" } },
      ],
    },
    select: { balance: true },
    orderBy: { balance: "desc" },
    take: 1,
  });
  return matches[0]?.balance.toNumber() ?? 0;
}

export async function getCofrinhoMovements(cofrinhoId: string, userId: string): Promise<CofrinhoMovementDTO[]> {
  const cofrinho = await prisma.$transaction(
    (tx) =>
      tx.cofrinho.findFirst({
        where: { id: cofrinhoId, userId },
        select: {
          balance: true,
          movements: {
            orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }],
            include: { transaction: { select: { account: { select: { name: true } } } } },
          },
        },
      }),
    { isolationLevel: "RepeatableRead" },
  );
  if (!cofrinho) throw new Error((await getTranslations("cofrinhos.errors"))("notFound"));
  let balanceCents = Math.round(cofrinho.balance.toNumber() * 100);
  return cofrinho.movements.map((row) => {
    const amount = row.amount.toNumber();
    const balanceAfter = balanceCents / 100;
    balanceCents -= Math.round(cofrinhoMovementDelta(row.kind, amount) * 100);
    return {
      id: row.id,
      amount,
      date: isoDay(row.date),
      kind: row.kind,
      balanceAfter,
      transactionId: row.transactionId,
      accountName: row.transaction?.account.name ?? null,
    };
  });
}

export async function getCofrinhoOptions(userId: string) {
  const rows = await prisma.cofrinho.findMany({
    where: { userId, archivedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true },
  });
  return rows;
}
