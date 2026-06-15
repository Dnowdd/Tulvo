import type { BankAccountDTO } from "@/lib/account-types";
import { todayUtc } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

export async function getBankAccounts(userId: string): Promise<BankAccountDTO[]> {
  const accounts = await prisma.bankAccount.findMany({
    where: { userId, archivedAt: null },
    orderBy: { createdAt: "asc" },
  });
  return accounts.map((account) => ({
    id: account.id,
    name: account.name,
    bank: account.bank,
    type: account.type,
    last4: account.last4,
    hue: account.hue,
    balance: account.balance.toNumber(),
  }));
}

export interface BankAccountWithSpark extends BankAccountDTO {
  spark: number[];
}

const SPARK_DAYS = 30;

export async function getBankAccountsWithSpark(userId: string): Promise<BankAccountWithSpark[]> {
  const accounts = await getBankAccounts(userId);
  if (accounts.length === 0) return [];

  const start = todayUtc();
  start.setUTCDate(start.getUTCDate() - (SPARK_DAYS - 1));

  const txs = await prisma.transaction.findMany({
    where: { userId, date: { gte: start } },
    select: { accountId: true, date: true, amount: true },
  });

  const dayIndex = (date: Date) => Math.floor((date.getTime() - start.getTime()) / 86_400_000);
  const netByAccount = new Map<string, number[]>();
  for (const tx of txs) {
    const i = dayIndex(tx.date);
    if (i < 0 || i >= SPARK_DAYS) continue;
    const arr = netByAccount.get(tx.accountId) ?? new Array(SPARK_DAYS).fill(0);
    arr[i] += tx.amount.toNumber();
    netByAccount.set(tx.accountId, arr);
  }

  return accounts.map((account) => {
    const daily = netByAccount.get(account.id);
    if (!daily) return { ...account, spark: new Array(SPARK_DAYS).fill(account.balance) };
    const windowNet = daily.reduce((s, n) => s + n, 0);
    let running = account.balance - windowNet;
    const spark = daily.map((n) => {
      running += n;
      return Math.round(running * 100) / 100;
    });
    return { ...account, spark };
  });
}
