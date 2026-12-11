"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { getCardInvoices, type PaidInvoiceDTO } from "@/lib/cards";
import { parseDay } from "@/lib/dates";
import { resolveMerchantId } from "@/lib/merchants/data";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export async function loadCardInvoices(cardId: string): Promise<PaidInvoiceDTO[]> {
  const user = await requireUser();
  return getCardInvoices(user.id, cardId, await getLocale());
}

export interface CreditCardInput {
  name: string;
  brand: string;
  last4: string;
  creditLimit: number;
  closingDay: number;
  dueDay: number;
  hue: number;
}

export interface CardExpenseInput {
  cardId: string;
  categoryId: string;
  description: string;
  amount: number;
  date: string;
  merchantId?: string | null;
}

async function parseCardInput(input: CreditCardInput) {
  const t = await getTranslations("cards.errors");
  const name = input.name.trim();
  if (!name || name.length > 40) throw new Error(t("nameLength"));
  const brand = input.brand.trim();
  if (!brand || brand.length > 20) throw new Error(t("brandLength"));
  const last4 = input.last4.trim();
  if (last4 && !/^\d{4}$/.test(last4)) throw new Error(t("last4"));
  if (!Number.isFinite(input.creditLimit) || input.creditLimit <= 0 || input.creditLimit > 999_999_999) {
    throw new Error(t("invalidLimit"));
  }
  const closingDay = Math.round(input.closingDay);
  const dueDay = Math.round(input.dueDay);
  if (closingDay < 1 || closingDay > 28 || dueDay < 1 || dueDay > 28) {
    throw new Error(t("invalidDays"));
  }
  const hue = Math.round(input.hue);
  if (hue < 0 || hue > 360) throw new Error(t("invalidColor"));
  return {
    name,
    brand,
    last4: last4 || null,
    creditLimit: Math.round(input.creditLimit * 100) / 100,
    closingDay,
    dueDay,
    hue,
  };
}

export async function createCreditCard(input: CreditCardInput) {
  const user = await requireUser();
  const data = await parseCardInput(input);
  await prisma.creditCard.create({ data: { ...data, userId: user.id } });
  revalidatePath("/", "layout");
}

export async function updateCreditCard(id: string, input: CreditCardInput) {
  const user = await requireUser();
  const data = await parseCardInput(input);
  await prisma.creditCard.update({ where: { id, userId: user.id }, data });
  revalidatePath("/", "layout");
}

export async function archiveCreditCard(id: string) {
  const user = await requireUser();
  await prisma.creditCard.update({ where: { id, userId: user.id }, data: { archivedAt: new Date() } });
  revalidatePath("/", "layout");
}

export async function createCardExpense(input: CardExpenseInput) {
  const user = await requireUser();
  const t = await getTranslations("cards.errors");
  const description = input.description.trim();
  if (!description || description.length > 80) throw new Error(t("descriptionLength"));
  if (!Number.isFinite(input.amount) || input.amount <= 0 || input.amount > 999_999_999) {
    throw new Error(t("invalidAmount"));
  }
  const amount = Math.round(input.amount * 100) / 100;
  const date = parseDay(input.date);

  const card = await prisma.creditCard.findFirst({
    where: { id: input.cardId, userId: user.id, archivedAt: null },
    select: { id: true },
  });
  if (!card) throw new Error(t("cardNotFound"));

  let categoryId: string | null = null;
  if (input.categoryId) {
    const category = await prisma.category.findFirst({
      where: { id: input.categoryId, userId: user.id },
      select: { id: true },
    });
    if (!category) throw new Error(t("categoryNotFound"));
    categoryId = category.id;
  }

  const merchantId = await resolveMerchantId(prisma, user.id, input.merchantId, description);
  await prisma.cardExpense.create({
    data: { userId: user.id, cardId: card.id, categoryId, merchantId, description, amount, date },
  });
  revalidatePath("/", "layout");
}

export async function deleteCardExpense(id: string) {
  const user = await requireUser();
  const t = await getTranslations("cards.errors");
  const expense = await prisma.cardExpense.findFirst({ where: { id, userId: user.id } });
  if (!expense) throw new Error(t("expenseNotFound"));
  if (expense.paidAt) throw new Error(t("expensePaid"));
  await prisma.cardExpense.delete({ where: { id } });
  revalidatePath("/", "layout");
}

export async function payInvoice(cardId: string, accountId: string, date: string) {
  const user = await requireUser();
  const t = await getTranslations("cards.errors");
  const paymentDate = parseDay(date);

  await prisma.$transaction(async (tx) => {
    const card = await tx.creditCard.findFirst({
      where: { id: cardId, userId: user.id, archivedAt: null },
      select: { id: true, name: true },
    });
    if (!card) throw new Error(t("cardNotFound"));

    const account = await tx.bankAccount.findFirst({
      where: { id: accountId, userId: user.id, archivedAt: null },
      select: { id: true },
    });
    if (!account) throw new Error(t("accountNotFound"));

    const open = await tx.cardExpense.aggregate({
      where: { cardId: card.id, paidAt: null },
      _sum: { amount: true },
    });
    const total = open._sum.amount?.toNumber() ?? 0;
    if (total <= 0) throw new Error(t("emptyInvoice"));

    await tx.cardExpense.updateMany({
      where: { cardId: card.id, paidAt: null },
      data: { paidAt: new Date() },
    });
    await tx.transaction.create({
      data: {
        userId: user.id,
        accountId: account.id,
        description: `Pagamento fatura ${card.name}`,
        amount: -total,
        date: paymentDate,
        kind: "SAIDA",
      },
    });
    await tx.bankAccount.update({ where: { id: account.id }, data: { balance: { decrement: total } } });
  });

  revalidatePath("/", "layout");
}
