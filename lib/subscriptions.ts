import { isoDay, todayUtc } from "@/lib/dates";
import { merchantSelect, toMerchantDTO } from "@/lib/merchants/data";
import type { MerchantDTO } from "@/lib/merchants/types";
import { prisma } from "@/lib/prisma";
import {
  chargeAmountOn,
  daysBetween,
  monthlyEquivalent,
  projectCharges,
  type IntervalUnit,
  type IntroKind,
  type ScheduleInput,
} from "@/lib/subscription-schedule";

export interface SubscriptionChargeDTO {
  id: string;
  dueDate: string;
  amount: number;
  linkedLabel: string | null;
  linkedKind: "transaction" | "card" | null;
}

export interface SubscriptionDTO extends ScheduleInput {
  id: string;
  name: string;
  merchant: MerchantDTO | null;
  plan: string | null;
  categoryId: string | null;
  categoryName: string | null;
  categoryHue: number | null;
  cardId: string | null;
  cardName: string | null;
  accountId: string | null;
  accountName: string | null;
  cancelReminder: boolean;
  status: "ACTIVE" | "CANCELED";
  canceledAt: string | null;
  accessUntil: string | null;
  hasAccess: boolean;
  accessDaysLeft: number | null;
  notes: string | null;
  nextAmount: number;
  daysUntil: number;
  overdue: boolean;
  monthly: number;
  totalPaid: number;
  charges: SubscriptionChargeDTO[];
}

export interface UpcomingCharge {
  subscriptionId: string;
  name: string;
  merchant: MerchantDTO | null;
  date: string;
  amount: number;
  daysUntil: number;
  overdue: boolean;
  intro: IntroKind | null;
}

export interface SubscriptionsData {
  active: SubscriptionDTO[];
  canceled: SubscriptionDTO[];
  monthly: number;
  yearly: number;
  next30: number;
  next30Count: number;
  toCancel: number;
  paidThisYear: number;
  upcoming: UpcomingCharge[];
}

const UPCOMING_DAYS = 60;

export async function getSubscriptions(userId: string): Promise<SubscriptionsData> {
  const rows = await prisma.subscription.findMany({
    where: { userId },
    orderBy: [{ nextChargeDate: "asc" }, { createdAt: "asc" }],
    include: {
      category: { select: { name: true, hue: true } },
      card: { select: { name: true } },
      account: { select: { name: true } },
      merchant: { select: merchantSelect },
      charges: {
        orderBy: { dueDate: "desc" },
        include: {
          transaction: { select: { description: true, account: { select: { name: true } } } },
          cardExpense: { select: { description: true, card: { select: { name: true } } } },
        },
      },
    },
  });
  const today = isoDay(todayUtc());
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const in30 = isoDay(new Date(todayUtc().getTime() + 30 * 86_400_000));
  const inUpcoming = isoDay(new Date(todayUtc().getTime() + UPCOMING_DAYS * 86_400_000));

  const all = rows.map((row): SubscriptionDTO => {
    const schedule: ScheduleInput = {
      amount: row.amount.toNumber(),
      intervalUnit: row.intervalUnit as IntervalUnit,
      intervalCount: row.intervalCount,
      billingDay: row.billingDay,
      nextChargeDate: isoDay(row.nextChargeDate),
      introKind: row.introKind as IntroKind | null,
      introAmount: row.introAmount?.toNumber() ?? null,
      introEndsAt: row.introEndsAt ? isoDay(row.introEndsAt) : null,
    };
    const charges = row.charges.map((charge): SubscriptionChargeDTO => ({
      id: charge.id,
      dueDate: isoDay(charge.dueDate),
      amount: charge.amount.toNumber(),
      linkedLabel: charge.transaction
        ? `${charge.transaction.description} · ${charge.transaction.account.name}`
        : charge.cardExpense
          ? `${charge.cardExpense.description} · ${charge.cardExpense.card.name}`
          : null,
      linkedKind: charge.transaction ? "transaction" : charge.cardExpense ? "card" : null,
    }));
    const daysUntil = daysBetween(today, schedule.nextChargeDate);
    return {
      ...schedule,
      id: row.id,
      name: row.name,
      merchant: toMerchantDTO(row.merchant),
      plan: row.plan,
      categoryId: row.categoryId,
      categoryName: row.category?.name ?? null,
      categoryHue: row.category?.hue ?? null,
      cardId: row.cardId,
      cardName: row.card?.name ?? null,
      accountId: row.accountId,
      accountName: row.account?.name ?? null,
      cancelReminder: row.cancelReminder,
      status: row.status,
      canceledAt: row.canceledAt ? isoDay(row.canceledAt) : null,
      accessUntil: row.accessUntil ? isoDay(row.accessUntil) : null,
      hasAccess: row.status === "CANCELED" && row.accessUntil != null && isoDay(row.accessUntil) >= today,
      accessDaysLeft: row.accessUntil ? daysBetween(today, isoDay(row.accessUntil)) : null,
      notes: row.notes,
      nextAmount: chargeAmountOn(schedule, schedule.nextChargeDate),
      daysUntil,
      overdue: row.status === "ACTIVE" && daysUntil < 0,
      monthly: monthlyEquivalent(schedule.amount, schedule.intervalUnit, schedule.intervalCount),
      totalPaid: charges.reduce((sum, charge) => sum + charge.amount, 0),
      charges,
    };
  });

  const active = all.filter((item) => item.status === "ACTIVE");
  const canceled = all
    .filter((item) => item.status === "CANCELED")
    .sort(
      (a, b) =>
        Number(b.hasAccess) - Number(a.hasAccess) ||
        (a.hasAccess ? a.accessUntil!.localeCompare(b.accessUntil!) : 0) ||
        (b.canceledAt ?? "").localeCompare(a.canceledAt ?? ""),
    );

  const upcoming: UpcomingCharge[] = [];
  for (const item of active) {
    const from = item.overdue ? item.nextChargeDate : today;
    for (const charge of projectCharges(item, from, inUpcoming)) {
      upcoming.push({
        subscriptionId: item.id,
        name: item.name,
        merchant: item.merchant,
        date: charge.date,
        amount: charge.amount,
        daysUntil: daysBetween(today, charge.date),
        overdue: charge.date < today,
        intro: item.introKind && item.introEndsAt && charge.date < item.introEndsAt ? item.introKind : null,
      });
    }
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  const within30 = upcoming.filter((charge) => charge.date <= in30);
  const monthly = active.reduce((sum, item) => sum + item.monthly, 0);

  return {
    active,
    canceled,
    monthly,
    yearly: monthly * 12,
    next30: within30.reduce((sum, charge) => sum + charge.amount, 0),
    next30Count: within30.filter((charge) => charge.amount > 0).length,
    toCancel: active.filter((item) => item.cancelReminder).length,
    paidThisYear: all
      .flatMap((item) => item.charges)
      .filter((charge) => charge.dueDate >= yearStart)
      .reduce((sum, charge) => sum + charge.amount, 0),
    upcoming,
  };
}
