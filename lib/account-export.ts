import "server-only";
import { prisma } from "@/lib/prisma";

export async function exportUserData(userId: string) {
  const owned = { where: { userId } };
  const [
    user,
    categories,
    bankAccounts,
    transactions,
    creditCards,
    cardExpenses,
    holdings,
    netWorthSnapshots,
    goals,
    cofrinhos,
    debts,
    simulations,
    subscriptions,
    subscriptionCharges,
    merchants,
    budgets,
    recurringEntries,
    recurringOccurrences,
  ] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, name: true, email: true, emailVerified: true, createdAt: true, updatedAt: true },
    }),
    prisma.category.findMany(owned),
    prisma.bankAccount.findMany(owned),
    prisma.transaction.findMany({ ...owned, orderBy: { date: "asc" } }),
    prisma.creditCard.findMany(owned),
    prisma.cardExpense.findMany({ ...owned, orderBy: { date: "asc" } }),
    prisma.holding.findMany({ ...owned, include: { valuations: true } }),
    prisma.netWorthSnapshot.findMany({ ...owned, orderBy: { date: "asc" } }),
    prisma.goal.findMany(owned),
    prisma.cofrinho.findMany({ ...owned, include: { movements: true } }),
    prisma.debt.findMany(owned),
    prisma.savedSimulation.findMany(owned),
    prisma.subscription.findMany(owned),
    prisma.subscriptionCharge.findMany(owned),
    prisma.merchant.findMany({
      ...owned,
      select: { id: true, name: true, imageType: true, createdAt: true, updatedAt: true },
    }),
    prisma.budget.findMany(owned),
    prisma.recurringEntry.findMany(owned),
    prisma.recurringOccurrence.findMany({ ...owned, orderBy: { dueDate: "asc" } }),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    format: "tulvo/v1",
    user,
    categories,
    bankAccounts,
    transactions,
    creditCards,
    cardExpenses,
    holdings,
    netWorthSnapshots,
    goals,
    cofrinhos,
    debts,
    simulations,
    subscriptions,
    subscriptionCharges,
    merchants,
    budgets,
    recurringEntries,
    recurringOccurrences,
  };
}
