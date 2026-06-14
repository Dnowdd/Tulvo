import type { BankAccountDTO } from "@/lib/account-types";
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
