import { isoDay, todayUtc } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

export interface NetWorthBreakdown {
  accountsTotal: number;
  investmentsTotal: number;
  cardsDebt: number;
  total: number;
}

export interface NetWorthPoint {
  date: string;
  total: number;
}

export async function computeNetWorth(userId: string): Promise<NetWorthBreakdown> {
  const [accountsAgg, cardsAgg, holdingsAgg, cofrinhosAgg] = await Promise.all([
    prisma.bankAccount.aggregate({ where: { userId, archivedAt: null }, _sum: { balance: true } }),
    prisma.cardExpense.aggregate({
      where: { userId, paidAt: null, card: { is: { archivedAt: null } } },
      _sum: { amount: true },
    }),
    prisma.holding.aggregate({ where: { userId, archivedAt: null }, _sum: { currentValue: true } }),
    prisma.cofrinho.aggregate({ where: { userId, archivedAt: null }, _sum: { balance: true } }),
  ]);

  const accountsTotal = (accountsAgg._sum.balance?.toNumber() ?? 0) + (cofrinhosAgg._sum.balance?.toNumber() ?? 0);
  const cardsDebt = cardsAgg._sum.amount?.toNumber() ?? 0;
  const investmentsTotal = holdingsAgg._sum.currentValue?.toNumber() ?? 0;
  return {
    accountsTotal,
    investmentsTotal,
    cardsDebt,
    total: accountsTotal + investmentsTotal - cardsDebt,
  };
}

export async function recordTodaySnapshot(userId: string, breakdown: NetWorthBreakdown) {
  const date = todayUtc();
  await prisma.netWorthSnapshot.upsert({
    where: { userId_date: { userId, date } },
    create: {
      userId,
      date,
      total: breakdown.total,
      accountsTotal: breakdown.accountsTotal,
      investmentsTotal: breakdown.investmentsTotal,
      cardsDebt: breakdown.cardsDebt,
    },
    update: {
      total: breakdown.total,
      accountsTotal: breakdown.accountsTotal,
      investmentsTotal: breakdown.investmentsTotal,
      cardsDebt: breakdown.cardsDebt,
    },
  });
}

export async function getNetWorthHistory(userId: string): Promise<NetWorthPoint[]> {
  const snapshots = await prisma.netWorthSnapshot.findMany({
    where: { userId },
    orderBy: { date: "asc" },
    select: { date: true, total: true },
  });
  return snapshots.map((snapshot) => ({ date: isoDay(snapshot.date), total: snapshot.total.toNumber() }));
}
