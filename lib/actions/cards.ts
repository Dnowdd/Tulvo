"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { getCardInvoices, type PaidInvoiceDTO } from "@/lib/cards";
import { parseDay } from "@/lib/dates";
import { resolveMerchantId } from "@/lib/merchants/data";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { ownedTagIds } from "@/lib/tags";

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
  tagIds?: string[];
  notes?: string | null;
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
  await prisma.$transaction(
    [
      prisma.creditCard.update({ where: { id, userId: user.id }, data: { archivedAt: new Date() } }),
      prisma.pluggyLink.deleteMany({ where: { creditCardId: id, userId: user.id } }),
    ],
    { isolationLevel: "Serializable" },
  );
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
  const notes = input.notes?.trim() || null;
  if (notes && notes.length > 1000) throw new Error(t("notesLength"));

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
  const tagErrors = await getTranslations("tags.errors");
  const tagIds = await ownedTagIds(prisma, user.id, input.tagIds, tagErrors("tooMany"), tagErrors("notFound"));
  await prisma.cardExpense.create({
    data: {
      userId: user.id,
      cardId: card.id,
      categoryId,
      merchantId,
      description,
      notes,
      amount,
      date,
      tags: { connect: tagIds.map((id) => ({ id })) },
    },
  });
  revalidatePath("/", "layout");
}

export async function deleteCardExpense(id: string) {
  const user = await requireUser();
  const t = await getTranslations("cards.errors");
  const expense = await prisma.cardExpense.findFirst({
    where: { id, userId: user.id },
    select: { paidAt: true, _count: { select: { adjustments: true } } },
  });
  if (!expense) throw new Error(t("expenseNotFound"));
  if (expense.paidAt) throw new Error(t("expensePaid"));
  if (expense._count.adjustments) throw new Error(t("expenseHasAdjustments"));
  try {
    const deleted = await prisma.cardExpense.deleteMany({
      where: { id, userId: user.id, paidAt: null, adjustments: { none: {} } },
    });
    if (!deleted.count) {
      const dependent = await prisma.cardExpense.count({ where: { userId: user.id, originalExpenseId: id } });
      throw new Error(t(dependent ? "expenseHasAdjustments" : "expensePaid"));
    }
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2003") {
      throw new Error(t("expenseHasAdjustments"));
    }
    throw error;
  }
  revalidatePath("/", "layout");
}

class InvoicePaymentError extends Error {}

export async function payInvoice(cardId: string, accountId: string, date: string, expectedAmount: number) {
  const user = await requireUser();
  const t = await getTranslations("cards.errors");
  const paymentDate = parseDay(date);

  try {
    await prisma.$transaction(async (tx) => {
      const card = await tx.creditCard.findFirst({
        where: { id: cardId, userId: user.id, archivedAt: null },
        select: { id: true, name: true },
      });
      if (!card) throw new InvoicePaymentError(t("cardNotFound"));

      const account = await tx.bankAccount.findFirst({
        where: { id: accountId, userId: user.id, archivedAt: null },
        select: { id: true },
      });
      if (!account) throw new InvoicePaymentError(t("accountNotFound"));

      const paid = await tx.cardExpense.updateManyAndReturn({
        where: { cardId: card.id, userId: user.id, paidAt: null },
        data: { paidAt: new Date() },
        select: { amount: true },
      });
      const totalCents = paid.reduce((sum, expense) => sum + Math.round(expense.amount.toNumber() * 100), 0);
      if (totalCents <= 0) throw new InvoicePaymentError(t("emptyInvoice"));
      if (!Number.isFinite(expectedAmount) || totalCents !== Math.round(expectedAmount * 100)) {
        throw new InvoicePaymentError(t("invoiceChanged"));
      }
      const total = totalCents / 100;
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
  } catch (error) {
    if (error instanceof InvoicePaymentError) return { ok: false as const, error: error.message };
    throw error;
  }

  revalidatePath("/", "layout");
  return { ok: true as const };
}
