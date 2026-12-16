"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { isoDay, parseDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { resolveMerchantId } from "@/lib/merchants/data";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { addInterval, chargeAmountOn, type IntervalUnit, type IntroKind } from "@/lib/subscription-schedule";

export interface SubscriptionInput {
  name: string;
  plan: string;
  categoryId: string;
  amount: number;
  intervalUnit: IntervalUnit;
  intervalCount: number;
  nextChargeDate: string;
  billingDay?: number;
  introKind: IntroKind | null;
  introAmount: number | null;
  introEndsAt: string | null;
  payment: "none" | "card" | "account";
  cardId: string;
  accountId: string;
  cancelReminder: boolean;
  notes: string;
  merchantId?: string | null;
}

export interface ChargeCandidate {
  kind: "transaction" | "card";
  id: string;
  description: string;
  source: string;
  date: string;
  amount: number;
}

export interface ChargeInput {
  amount: number;
  link: { kind: "transaction" | "card"; id: string } | null;
}

const UNITS: IntervalUnit[] = ["WEEK", "MONTH", "YEAR"];
const INTROS: IntroKind[] = ["FREE", "PREPAID", "DISCOUNT"];
const CANDIDATE_WINDOW_MS = 7 * 86_400_000;

function money(value: number, message: string, allowZero = false) {
  if (!Number.isFinite(value) || value < 0 || (!allowZero && value === 0) || value > 999_999_999) {
    throw new Error(message);
  }
  return Math.round(value * 100) / 100;
}

async function parseInput(tx: Prisma.TransactionClient, userId: string, input: SubscriptionInput) {
  const t = await getTranslations("subscriptions.errors");
  const name = input.name.trim();
  if (!name || name.length > 60) throw new Error(t("nameRequired"));
  const plan = input.plan.trim().slice(0, 60) || null;
  const notes = input.notes.trim().slice(0, 500) || null;
  const amount = money(input.amount, t("amountRequired"));
  if (!UNITS.includes(input.intervalUnit)) throw new Error(t("invalidInterval"));
  if (!Number.isInteger(input.intervalCount) || input.intervalCount < 1 || input.intervalCount > 36) {
    throw new Error(t("intervalRange"));
  }

  const introKind = input.introKind && INTROS.includes(input.introKind) ? input.introKind : null;
  const introEndsAt = introKind ? (input.introEndsAt ? parseDay(input.introEndsAt) : null) : null;
  if (introKind && !introEndsAt) throw new Error(t("introEndsRequired"));
  const introAmount =
    introKind === "DISCOUNT" ? money(input.introAmount ?? Number.NaN, t("introAmountRequired"), true) : null;
  if (introAmount !== null && introAmount >= amount) {
    throw new Error(t("introAmountTooHigh"));
  }
  const nextChargeDate =
    introKind === "FREE" || introKind === "PREPAID" ? introEndsAt! : parseDay(input.nextChargeDate);
  const chargeDay = nextChargeDate.getUTCDate();
  const lastDayOfMonth = new Date(
    Date.UTC(nextChargeDate.getUTCFullYear(), nextChargeDate.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const preferredBillingDay = input.billingDay ?? chargeDay;
  const billingDay =
    input.intervalUnit !== "WEEK" &&
    chargeDay === lastDayOfMonth &&
    Number.isInteger(preferredBillingDay) &&
    preferredBillingDay >= chargeDay &&
    preferredBillingDay <= 31
      ? preferredBillingDay
      : chargeDay;

  let categoryId: string | null = null;
  if (input.categoryId) {
    const category = await tx.category.findFirst({
      where: { id: input.categoryId, userId, kind: "DESPESA" },
      select: { id: true },
    });
    if (!category) throw new Error(t("categoryNotFound"));
    categoryId = category.id;
  }
  let cardId: string | null = null;
  let accountId: string | null = null;
  if (input.payment === "card") {
    const card = await tx.creditCard.findFirst({
      where: { id: input.cardId, userId, archivedAt: null },
      select: { id: true },
    });
    if (!card) throw new Error(t("cardNotFound"));
    cardId = card.id;
  } else if (input.payment === "account") {
    const account = await tx.bankAccount.findFirst({
      where: { id: input.accountId, userId, archivedAt: null },
      select: { id: true },
    });
    if (!account) throw new Error(t("accountNotFound"));
    accountId = account.id;
  }

  return {
    name,
    plan,
    notes,
    amount,
    intervalUnit: input.intervalUnit,
    intervalCount: input.intervalCount,
    billingDay,
    nextChargeDate,
    introKind,
    introAmount,
    introEndsAt,
    categoryId,
    cardId,
    accountId,
    cancelReminder: Boolean(input.cancelReminder),
    merchantId: await resolveMerchantId(tx, userId, input.merchantId, name),
  };
}

async function findOwned(tx: Prisma.TransactionClient, userId: string, id: string) {
  const subscription = await tx.subscription.findFirst({ where: { id, userId } });
  if (!subscription) throw new Error((await getTranslations("subscriptions.errors"))("notFound"));
  return subscription;
}

function done() {
  revalidatePath("/", "layout");
}

export async function createSubscription(input: SubscriptionInput) {
  const user = await requireUser();
  await prisma.$transaction(async (tx) => {
    const data = await parseInput(tx, user.id, input);
    await tx.subscription.create({ data: { ...data, userId: user.id } });
  });
  done();
}

export async function updateSubscription(id: string, input: SubscriptionInput) {
  const user = await requireUser();
  await prisma.$transaction(async (tx) => {
    await findOwned(tx, user.id, id);
    const data = await parseInput(tx, user.id, input);
    await tx.subscription.update({ where: { id }, data });
  });
  done();
}

export async function reactivateSubscription(id: string, input: SubscriptionInput) {
  const user = await requireUser();
  const t = await getTranslations("subscriptions.errors");
  await prisma.$transaction(async (tx) => {
    const subscription = await findOwned(tx, user.id, id);
    if (subscription.status !== "CANCELED") throw new Error(t("alreadyActive"));
    const data = await parseInput(tx, user.id, input);
    await tx.subscription.update({
      where: { id },
      data: { ...data, status: "ACTIVE", canceledAt: null, accessUntil: null },
    });
  });
  done();
}

export async function cancelSubscription(id: string, accessUntil: string | null) {
  const user = await requireUser();
  const t = await getTranslations("subscriptions.errors");
  const until = accessUntil ? parseDay(accessUntil) : null;
  await prisma.$transaction(async (tx) => {
    const subscription = await findOwned(tx, user.id, id);
    if (subscription.status === "CANCELED") throw new Error(t("alreadyCanceled"));
    await tx.subscription.update({
      where: { id },
      data: { status: "CANCELED", canceledAt: new Date(), cancelReminder: false, accessUntil: until },
    });
  });
  done();
}

export async function setCancelReminder(id: string, value: boolean) {
  const user = await requireUser();
  await prisma.subscription.update({ where: { id, userId: user.id }, data: { cancelReminder: value } });
  done();
}

export async function deleteSubscription(id: string) {
  const user = await requireUser();
  await prisma.subscription.delete({ where: { id, userId: user.id } });
  done();
}

function schedule(subscription: Awaited<ReturnType<typeof findOwned>>) {
  return {
    amount: subscription.amount.toNumber(),
    intervalUnit: subscription.intervalUnit as IntervalUnit,
    intervalCount: subscription.intervalCount,
    billingDay: subscription.billingDay,
    nextChargeDate: isoDay(subscription.nextChargeDate),
    introKind: subscription.introKind as IntroKind | null,
    introAmount: subscription.introAmount?.toNumber() ?? null,
    introEndsAt: subscription.introEndsAt ? isoDay(subscription.introEndsAt) : null,
  };
}

function normalize(text: string) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export async function listChargeCandidates(id: string): Promise<ChargeCandidate[]> {
  const user = await requireUser();
  const subscription = await findOwned(prisma, user.id, id);
  const plan = schedule(subscription);
  const expected = chargeAmountOn(plan, plan.nextChargeDate) || plan.amount;
  const center = subscription.nextChargeDate.getTime();
  const date = { gte: new Date(center - CANDIDATE_WINDOW_MS), lte: new Date(center + CANDIDATE_WINDOW_MS) };
  const [transactions, expenses] = await Promise.all([
    prisma.transaction.findMany({
      where: { userId: user.id, kind: "SAIDA", subscriptionCharge: null, investmentMovementMatch: null, date },
      select: { id: true, description: true, amount: true, date: true, account: { select: { name: true } } },
      take: 200,
    }),
    prisma.cardExpense.findMany({
      where: { userId: user.id, subscriptionCharge: null, date },
      select: { id: true, description: true, amount: true, date: true, card: { select: { name: true } } },
      take: 200,
    }),
  ]);
  const words = normalize(subscription.name)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2);
  const candidates = [
    ...transactions.map((row) => ({
      kind: "transaction" as const,
      id: row.id,
      description: row.description,
      source: row.account.name,
      date: isoDay(row.date),
      amount: Math.abs(row.amount.toNumber()),
    })),
    ...expenses.map((row) => ({
      kind: "card" as const,
      id: row.id,
      description: row.description,
      source: row.card.name,
      date: isoDay(row.date),
      amount: row.amount.toNumber(),
    })),
  ];
  const scored = candidates
    .map((candidate) => {
      const named = words.some((word) => normalize(candidate.description).includes(word));
      const diff = Math.abs(candidate.amount - expected) / expected;
      const days = Math.abs(new Date(`${candidate.date}T00:00:00Z`).getTime() - center) / 86_400_000;
      return { candidate, keep: named || diff <= 0.25, score: (named ? 0 : 10) + diff * 20 + days };
    })
    .filter((item) => item.keep)
    .sort((a, b) => a.score - b.score);
  return scored.slice(0, 8).map((item) => item.candidate);
}

export async function recordCharge(id: string, input: ChargeInput) {
  const user = await requireUser();
  const t = await getTranslations("subscriptions.errors");
  await prisma.$transaction(
    async (tx) => {
      const subscription = await findOwned(tx, user.id, id);
      if (subscription.status !== "ACTIVE") throw new Error(t("reactivateToCharge"));
      const amount = money(input.amount, t("chargedAmountRequired"), true);
      let transactionId: string | null = null;
      let cardExpenseId: string | null = null;
      if (input.link?.kind === "transaction") {
        const row = await tx.transaction.findFirst({
          where: { id: input.link.id, userId: user.id, subscriptionCharge: null, investmentMovementMatch: null },
          select: { id: true },
        });
        if (!row) throw new Error(t("transactionUnavailable"));
        transactionId = row.id;
      } else if (input.link?.kind === "card") {
        const row = await tx.cardExpense.findFirst({
          where: { id: input.link.id, userId: user.id, subscriptionCharge: null },
          select: { id: true },
        });
        if (!row) throw new Error(t("cardExpenseUnavailable"));
        cardExpenseId = row.id;
      }
      const plan = schedule(subscription);
      await tx.subscriptionCharge.create({
        data: {
          userId: user.id,
          subscriptionId: id,
          dueDate: subscription.nextChargeDate,
          amount,
          transactionId,
          cardExpenseId,
        },
      });
      await tx.subscription.update({
        where: { id },
        data: {
          nextChargeDate: parseDay(
            addInterval(plan.nextChargeDate, plan.intervalUnit, plan.intervalCount, plan.billingDay),
          ),
        },
      });
    },
    { isolationLevel: "Serializable" },
  );
  done();
}

export async function skipCharge(id: string) {
  const user = await requireUser();
  const t = await getTranslations("subscriptions.errors");
  await prisma.$transaction(async (tx) => {
    const subscription = await findOwned(tx, user.id, id);
    if (subscription.status !== "ACTIVE") throw new Error(t("isCanceled"));
    const plan = schedule(subscription);
    await tx.subscription.update({
      where: { id },
      data: {
        nextChargeDate: parseDay(
          addInterval(plan.nextChargeDate, plan.intervalUnit, plan.intervalCount, plan.billingDay),
        ),
      },
    });
  });
  done();
}

export async function deleteCharge(chargeId: string) {
  const user = await requireUser();
  const t = await getTranslations("subscriptions.errors");
  await prisma.$transaction(async (tx) => {
    const charge = await tx.subscriptionCharge.findFirst({
      where: { id: chargeId, userId: user.id },
      include: { subscription: true },
    });
    if (!charge) throw new Error(t("chargeNotFound"));
    const latest = await tx.subscriptionCharge.findFirst({
      where: { subscriptionId: charge.subscriptionId },
      orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }],
      select: { id: true },
    });
    await tx.subscriptionCharge.delete({ where: { id: charge.id } });
    const plan = schedule(charge.subscription);
    const advancedFrom = addInterval(isoDay(charge.dueDate), plan.intervalUnit, plan.intervalCount, plan.billingDay);
    if (latest?.id === charge.id && advancedFrom === plan.nextChargeDate) {
      await tx.subscription.update({ where: { id: charge.subscriptionId }, data: { nextChargeDate: charge.dueDate } });
    }
  });
  done();
}
