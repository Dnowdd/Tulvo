import { randomUUID } from "node:crypto";
import type { Prisma } from "@/lib/generated/prisma/client";

interface TransferAccount {
  id: string;
  name: string;
}

export function transferEntries(
  userId: string,
  from: TransferAccount,
  to: TransferAccount,
  date: Date,
  amount: number,
  description = `Transferência: ${from.name} → ${to.name}`,
) {
  const shared = { userId, date, description, kind: "MOVIMENTACAO" as const, transferGroupId: randomUUID() };
  return {
    outgoing: { ...shared, accountId: from.id, amount: -amount },
    incoming: { ...shared, accountId: to.id, amount },
  };
}

export async function incrementAccountBalances(tx: Prisma.TransactionClient, changes: ReadonlyMap<string, number>) {
  for (const accountId of [...changes.keys()].sort()) {
    const amount = changes.get(accountId);
    if (amount) {
      await tx.bankAccount.update({ where: { id: accountId }, data: { balance: { increment: amount } } });
    }
  }
}
