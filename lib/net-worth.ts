import { cofrinhoMovementDelta } from "@/lib/cofrinho-types";
import { isoDay, todayUtc } from "@/lib/dates";
import { getHoldingInvestmentScope } from "@/lib/investments";
import { effectiveHoldingValue, investmentValueFields } from "@/lib/pluggy/holding-value";
import { prisma } from "@/lib/prisma";

export interface NetWorthBreakdown {
  accountsTotal: number;
  cofrinhosTotal: number;
  investmentsTotal: number;
  cardsDebt: number;
  total: number;
}

export interface NetWorthPoint {
  date: string;
  total: number;
}

export async function computeNetWorth(userId: string): Promise<NetWorthBreakdown> {
  const scope = await getHoldingInvestmentScope(userId);
  const investments = scope
    ? prisma.holding
        .findMany({
          where: { userId, archivedAt: null },
          select: { currentValue: true, investmentLink: { select: investmentValueFields } },
        })
        .then((holdings) => holdings.reduce((total, holding) => total + effectiveHoldingValue(holding, scope).value, 0))
    : prisma.holding
        .aggregate({ where: { userId, archivedAt: null }, _sum: { currentValue: true } })
        .then(({ _sum }) => _sum.currentValue?.toNumber() ?? 0);
  const [accountsAgg, cardsAgg, investmentsTotal, cofrinhosAgg] = await Promise.all([
    prisma.bankAccount.aggregate({ where: { userId, archivedAt: null }, _sum: { balance: true } }),
    prisma.cardExpense.aggregate({
      where: { userId, paidAt: null, card: { is: { archivedAt: null } } },
      _sum: { amount: true },
    }),
    investments,
    prisma.cofrinho.aggregate({ where: { userId, archivedAt: null }, _sum: { balance: true } }),
  ]);

  const accountsTotal = accountsAgg._sum.balance?.toNumber() ?? 0;
  const cofrinhosTotal = cofrinhosAgg._sum.balance?.toNumber() ?? 0;
  const cardsDebt = cardsAgg._sum.amount?.toNumber() ?? 0;
  return {
    accountsTotal,
    cofrinhosTotal,
    investmentsTotal,
    cardsDebt,
    total: accountsTotal + cofrinhosTotal + investmentsTotal - cardsDebt,
  };
}

export async function recordTodaySnapshot(userId: string, breakdown: NetWorthBreakdown) {
  const date = todayUtc();
  const cashTotal = breakdown.accountsTotal + breakdown.cofrinhosTotal;
  await prisma.netWorthSnapshot.upsert({
    where: { userId_date: { userId, date } },
    create: {
      userId,
      date,
      total: breakdown.total,
      accountsTotal: cashTotal,
      investmentsTotal: breakdown.investmentsTotal,
      cardsDebt: breakdown.cardsDebt,
    },
    update: {
      total: breakdown.total,
      accountsTotal: cashTotal,
      investmentsTotal: breakdown.investmentsTotal,
      cardsDebt: breakdown.cardsDebt,
    },
  });
}

function dayTs(date: Date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export async function reconstructNetWorthHistory(
  userId: string,
  current?: NetWorthBreakdown,
): Promise<NetWorthPoint[]> {
  const breakdown = current ?? (await computeNetWorth(userId));

  const [txs, valuations, movements, expenses] = await Promise.all([
    prisma.transaction.findMany({ where: { userId }, select: { date: true, amount: true } }),
    prisma.holdingValuation.findMany({
      where: { holding: { is: { userId } } },
      select: { holdingId: true, date: true, value: true },
      orderBy: { date: "asc" },
    }),
    prisma.cofrinhoMovement.findMany({
      where: { cofrinho: { is: { userId } } },
      select: { date: true, amount: true, kind: true },
    }),
    prisma.cardExpense.findMany({ where: { userId }, select: { date: true, amount: true, paidAt: true } }),
  ]);

  const todayTs = dayTs(todayUtc());
  const dateSet = new Set<number>([todayTs]);
  for (const t of txs) dateSet.add(dayTs(t.date));
  for (const v of valuations) dateSet.add(dayTs(v.date));
  for (const m of movements) dateSet.add(dayTs(m.date));
  for (const e of expenses) dateSet.add(dayTs(e.date));
  const dates = [...dateSet].sort((a, b) => a - b);

  const totalTx = txs.reduce((s, t) => s + t.amount.toNumber(), 0);
  const totalMov = movements.reduce((s, m) => s + cofrinhoMovementDelta(m.kind, m.amount.toNumber()), 0);

  const txByDate = new Map<number, number>();
  for (const t of txs) txByDate.set(dayTs(t.date), (txByDate.get(dayTs(t.date)) ?? 0) + t.amount.toNumber());
  const movByDate = new Map<number, number>();
  for (const m of movements) {
    const v = cofrinhoMovementDelta(m.kind, m.amount.toNumber());
    movByDate.set(dayTs(m.date), (movByDate.get(dayTs(m.date)) ?? 0) + v);
  }

  const valByHolding = new Map<string, { ts: number; value: number }[]>();
  for (const v of valuations) {
    const arr = valByHolding.get(v.holdingId) ?? [];
    arr.push({ ts: dayTs(v.date), value: v.value.toNumber() });
    valByHolding.set(v.holdingId, arr);
  }

  const expenseRows = expenses.map((e) => ({
    ts: dayTs(e.date),
    amount: e.amount.toNumber(),
    paidTs: e.paidAt ? dayTs(e.paidAt) : null,
  }));

  let cumTx = 0;
  let cumMov = 0;
  const points: { date: Date; total: number; accountsTotal: number; investmentsTotal: number; cardsDebt: number }[] =
    [];

  for (const d of dates) {
    cumTx += txByDate.get(d) ?? 0;
    cumMov += movByDate.get(d) ?? 0;
    const accountsTotal = breakdown.accountsTotal + breakdown.cofrinhosTotal - (totalTx - cumTx) - (totalMov - cumMov);

    let investmentsTotal = 0;
    for (const series of valByHolding.values()) {
      let last = 0;
      for (const point of series) {
        if (point.ts <= d) last = point.value;
        else break;
      }
      investmentsTotal += last;
    }
    if (d === todayTs) investmentsTotal = breakdown.investmentsTotal;

    let cardsDebt = 0;
    for (const e of expenseRows) {
      if (e.ts <= d && (e.paidTs == null || e.paidTs > d)) cardsDebt += e.amount;
    }

    const round = (n: number) => Math.round(n * 100) / 100;
    points.push({
      date: new Date(d),
      total: round(accountsTotal + investmentsTotal - cardsDebt),
      accountsTotal: round(accountsTotal),
      investmentsTotal: round(investmentsTotal),
      cardsDebt: round(cardsDebt),
    });
  }

  await prisma.$transaction([
    prisma.netWorthSnapshot.deleteMany({ where: { userId } }),
    prisma.netWorthSnapshot.createMany({ data: points.map((p) => ({ userId, ...p })), skipDuplicates: true }),
  ]);

  return points.map((p) => ({ date: isoDay(p.date), total: p.total }));
}

export async function getNetWorthHistory(userId: string): Promise<NetWorthPoint[]> {
  const snapshots = await prisma.netWorthSnapshot.findMany({
    where: { userId },
    orderBy: { date: "asc" },
    select: { date: true, total: true },
  });
  return snapshots.map((snapshot) => ({ date: isoDay(snapshot.date), total: snapshot.total.toNumber() }));
}
