"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { isoDay, parseDay, todayUtc } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { resolveMerchantId } from "@/lib/merchants/data";
import { prisma } from "@/lib/prisma";
import { addDays, isValidRule, occurrencesBetween, type RecurrenceRule } from "@/lib/recurrence-math";
import { isUniqueViolation, postOccurrence, toRule } from "@/lib/recurring-post";
import { requireUser } from "@/lib/session";
import type { IntervalUnit } from "@/lib/subscription-schedule";

export interface RecurringInput {
  description: string;
  amount: number;
  kind: "ENTRADA" | "SAIDA" | "MOVIMENTACAO";
  accountId: string;
  toAccountId?: string | null;
  categoryId: string;
  merchantId?: string | null;
  frequency: IntervalUnit;
  anchorDay: number;
  startDate: string;
  end: "never" | "date" | "count";
  endDate: string;
  maxOccurrences: number;
  mode: "AUTO" | "CONFIRM";
}

export interface ConfirmBillInput {
  amount: number;
  date: string;
}

const FREQUENCIES: IntervalUnit[] = ["WEEK", "MONTH", "YEAR"];
const getErrors = () => getTranslations("bills.errors");

function day(value: string, message: string) {
  try {
    return parseDay(value);
  } catch {
    throw new Error(message);
  }
}

function money(value: number, message: string) {
  if (!Number.isFinite(value) || value <= 0 || value > 999_999_999) throw new Error(message);
  return Math.round(value * 100) / 100;
}

async function parseInput(tx: Prisma.TransactionClient, userId: string, input: RecurringInput) {
  const t = await getErrors();
  const description = input.description.trim();
  if (!description || description.length > 80) throw new Error(t("descriptionLength"));
  if (input.kind !== "ENTRADA" && input.kind !== "SAIDA" && input.kind !== "MOVIMENTACAO")
    throw new Error(t("invalidKind"));
  if (!FREQUENCIES.includes(input.frequency)) throw new Error(t("invalidFrequency"));
  if (input.mode !== "AUTO" && input.mode !== "CONFIRM") throw new Error(t("invalidMode"));
  const amount = money(input.amount, t("invalidAmount"));
  const startDate = day(input.startDate, t("invalidDate"));
  const anchorDay = input.frequency === "YEAR" ? startDate.getUTCDate() : input.anchorDay;
  const rule: RecurrenceRule = {
    frequency: input.frequency,
    anchorDay,
    startDate: isoDay(startDate),
    endDate: null,
    maxOccurrences: null,
  };
  if (!isValidRule(rule)) throw new Error(t("invalidDay"));

  let endDate: Date | null = null;
  let maxOccurrences: number | null = null;
  if (input.end === "date") {
    endDate = day(input.endDate, t("invalidDate"));
    if (endDate < startDate) throw new Error(t("endBeforeStart"));
  } else if (input.end === "count") {
    if (!Number.isInteger(input.maxOccurrences) || input.maxOccurrences < 1 || input.maxOccurrences > 600) {
      throw new Error(t("invalidCount"));
    }
    maxOccurrences = input.maxOccurrences;
  }

  const account = await tx.bankAccount.findFirst({
    where: { id: input.accountId, userId, archivedAt: null },
    select: { id: true },
  });
  if (!account) throw new Error(t("accountNotFound"));

  const transfer = input.kind === "MOVIMENTACAO";
  let toAccountId: string | null = null;
  if (transfer) {
    if (!input.toAccountId || input.toAccountId === input.accountId) throw new Error(t("transferTarget"));
    const destination = await tx.bankAccount.findFirst({
      where: { id: input.toAccountId, userId, archivedAt: null },
      select: { id: true },
    });
    if (!destination) throw new Error(t("accountNotFound"));
    toAccountId = destination.id;
  }

  let categoryId: string | null = null;
  if (input.categoryId && !transfer) {
    const category = await tx.category.findFirst({
      where: { id: input.categoryId, userId, kind: input.kind === "ENTRADA" ? "RECEITA" : "DESPESA" },
      select: { id: true },
    });
    if (!category) throw new Error(t("categoryNotFound"));
    categoryId = category.id;
  }

  return {
    description,
    amount,
    kind: input.kind,
    accountId: account.id,
    toAccountId,
    categoryId,
    merchantId: transfer ? null : await resolveMerchantId(tx, userId, input.merchantId, description),
    frequency: input.frequency,
    anchorDay,
    startDate,
    endDate,
    maxOccurrences,
    mode: input.mode,
  };
}

async function findOwned(tx: Prisma.TransactionClient, userId: string, id: string) {
  const entry = await tx.recurringEntry.findFirst({ where: { id, userId } });
  if (!entry) throw new Error((await getErrors())("notFound"));
  return entry;
}

function done() {
  revalidatePath("/", "layout");
}

export async function createRecurring(input: RecurringInput) {
  const user = await requireUser();
  await prisma.$transaction(async (tx) => {
    const data = await parseInput(tx, user.id, input);
    await tx.recurringEntry.create({ data: { ...data, userId: user.id } });
  });
  done();
}

export async function updateRecurring(id: string, input: RecurringInput) {
  const user = await requireUser();
  await prisma.$transaction(async (tx) => {
    const entry = await findOwned(tx, user.id, id);
    const data = await parseInput(tx, user.id, input);
    const scheduleChanged =
      entry.frequency !== data.frequency ||
      entry.anchorDay !== data.anchorDay ||
      entry.startDate.getTime() !== data.startDate.getTime();
    let resumeOn = entry.resumeOn;
    if (scheduleChanged) {
      const latest = await tx.recurringOccurrence.findFirst({
        where: { entryId: id },
        orderBy: { dueDate: "desc" },
        select: { dueDate: true },
      });
      const after = latest ? parseDay(addDays(isoDay(latest.dueDate), 1)) : null;
      if (after && (!resumeOn || after > resumeOn)) resumeOn = after;
    }
    await tx.recurringEntry.update({ where: { id }, data: { ...data, resumeOn } });
  });
  done();
}

export async function endRecurring(id: string) {
  const user = await requireUser();
  await prisma.recurringEntry.update({ where: { id, userId: user.id }, data: { endedAt: new Date() } });
  done();
}

export async function resumeRecurring(id: string) {
  const user = await requireUser();
  await prisma.recurringEntry.update({
    where: { id, userId: user.id },
    data: { endedAt: null, resumeOn: todayUtc() },
  });
  done();
}

export async function deleteRecurring(id: string) {
  const user = await requireUser();
  await prisma.recurringEntry.delete({ where: { id, userId: user.id } });
  done();
}

async function scheduledOccurrence(userId: string, id: string, dueDate: string) {
  const t = await getErrors();
  const entry = await findOwned(prisma, userId, id);
  if (entry.endedAt) throw new Error(t("ended"));
  const date = isoDay(day(dueDate, t("invalidDate")));
  if (!occurrencesBetween(toRule(entry), date, date).includes(date)) throw new Error(t("notScheduled"));
  return { entry, date };
}

export async function confirmBill(id: string, dueDate: string, input: ConfirmBillInput) {
  const user = await requireUser();
  const { entry, date } = await scheduledOccurrence(user.id, id, dueDate);
  const t = await getErrors();
  const amount = money(input.amount, t("invalidAmount"));
  const postedOn = isoDay(day(input.date, t("invalidDate")));
  const account = await prisma.bankAccount.findFirst({
    where: { id: entry.accountId, userId: user.id, archivedAt: null },
    select: { id: true },
  });
  if (!account) throw new Error(t("accountNotFound"));
  if (entry.kind === "MOVIMENTACAO") {
    const destination = entry.toAccountId
      ? await prisma.bankAccount.findFirst({
          where: { id: entry.toAccountId, userId: user.id, archivedAt: null },
          select: { id: true },
        })
      : null;
    if (!destination) throw new Error(t("accountNotFound"));
  }
  const posted = await postOccurrence(prisma, user.id, entry, date, amount, postedOn);
  if (!posted) throw new Error(t("alreadyResolved"));
  done();
}

export async function skipBill(id: string, dueDate: string) {
  const user = await requireUser();
  const { date } = await scheduledOccurrence(user.id, id, dueDate);
  const t = await getErrors();
  try {
    await prisma.recurringOccurrence.create({
      data: { userId: user.id, entryId: id, dueDate: parseDay(date), status: "SKIPPED" },
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new Error(t("alreadyResolved"));
    throw error;
  }
  done();
}
