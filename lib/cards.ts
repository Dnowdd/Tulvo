import { dayLabel } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

export interface CardExpenseDTO {
  id: string;
  description: string;
  categoryName: string | null;
  dayLabel: string;
  amount: number;
}

export interface CreditCardDTO {
  id: string;
  name: string;
  brand: string;
  last4: string | null;
  creditLimit: number;
  closingDay: number;
  dueDay: number;
  hue: number;
  openAmount: number;
  recentExpenses: CardExpenseDTO[];
}

export async function getCreditCards(userId: string): Promise<CreditCardDTO[]> {
  const [cards, openSums] = await Promise.all([
    prisma.creditCard.findMany({
      where: { userId, archivedAt: null },
      orderBy: { createdAt: "asc" },
      include: {
        expenses: {
          where: { paidAt: null },
          orderBy: [{ date: "desc" }, { createdAt: "desc" }],
          take: 4,
          include: { category: { select: { name: true } } },
        },
      },
    }),
    prisma.cardExpense.groupBy({
      by: ["cardId"],
      where: { userId, paidAt: null, card: { is: { archivedAt: null } } },
      _sum: { amount: true },
    }),
  ]);

  const openByCard = new Map(openSums.map((row) => [row.cardId, row._sum.amount?.toNumber() ?? 0]));

  return cards.map((card) => ({
    id: card.id,
    name: card.name,
    brand: card.brand,
    last4: card.last4,
    creditLimit: card.creditLimit.toNumber(),
    closingDay: card.closingDay,
    dueDay: card.dueDay,
    hue: card.hue,
    openAmount: openByCard.get(card.id) ?? 0,
    recentExpenses: card.expenses.map((expense) => ({
      id: expense.id,
      description: expense.description,
      categoryName: expense.category?.name ?? null,
      dayLabel: dayLabel(expense.date),
      amount: expense.amount.toNumber(),
    })),
  }));
}
