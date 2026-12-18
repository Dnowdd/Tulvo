import { getTranslations } from "next-intl/server";
import type { IconName } from "@/components/ui/Icon";
import { getBills } from "@/lib/bills";
import { getBudgets } from "@/lib/budgets";
import { getCofrinhos } from "@/lib/cofrinhos";
import { getCreditCards } from "@/lib/cards";
import { getDebts } from "@/lib/debts";
import { isoDay, todayUtc } from "@/lib/dates";
import { kindOfNotification, reminderKey, type ReminderKind } from "@/lib/reminders-core";
import type { Locale } from "@/i18n/config";
import { fmt, fmt0 } from "@/lib/format";
import { getGoals } from "@/lib/goals";
import { getSubscriptions } from "@/lib/subscriptions";

export interface AppNotification {
  id: string;
  key: string;
  kind: ReminderKind;
  icon: IconName;
  title: string;
  sub: string;
  href: string;
  tone: "warn" | "pos";
}

function nextDue(dueDay: number) {
  const now = todayUtc();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const due = new Date(Date.UTC(y, dueDay < d ? m + 1 : m, dueDay));
  return { days: Math.round((due.getTime() - now.getTime()) / 86_400_000), date: isoDay(due) };
}

type Translator = Awaited<ReturnType<typeof getTranslations<"shell.notifications">>>;

function relativeDays(t: Translator, days: number) {
  if (days < -1) return t("relative.ago", { days: -days });
  if (days === -1) return t("relative.yesterday");
  if (days === 0) return t("relative.today");
  if (days === 1) return t("relative.tomorrow");
  return t("relative.in", { days });
}

function dueLabel(t: Translator, days: number) {
  if (days < 0) return t("due.overdue");
  if (days === 0) return t("due.today");
  if (days === 1) return t("due.tomorrow");
  return t("due.in", { days });
}

type NotificationDraft = Omit<AppNotification, "key" | "kind"> & { period?: string | null };

export async function getNotifications(userId: string, locale?: Locale): Promise<AppNotification[]> {
  const t = locale
    ? await getTranslations({ locale, namespace: "shell.notifications" })
    : await getTranslations("shell.notifications");
  const [cards, goals, savings, debts, subscriptions, budgets, bills] = await Promise.all([
    getCreditCards(userId),
    getGoals(userId),
    getCofrinhos(userId),
    getDebts(userId),
    getSubscriptions(userId),
    getBudgets(userId),
    getBills(userId),
  ]);
  const drafts: NotificationDraft[] = [];
  const month = isoDay(todayUtc()).slice(0, 7);

  for (const card of cards) {
    if (card.openAmount <= 0) continue;
    const { days, date: dueDate } = nextDue(card.dueDay);
    if (days > 7) continue;
    const when = dueLabel(t, Math.max(days, 0));
    drafts.push({
      id: `card-${card.id}`,
      period: dueDate,
      icon: "card",
      title: t("card.title", { name: card.name, when }),
      sub: t("card.sub", { amount: fmt0(card.openAmount) }),
      href: "/cartoes",
      tone: "warn",
    });
  }

  for (const goal of goals.goals) {
    if (goal.done)
      drafts.push({
        id: `goal-${goal.id}`,
        icon: "target",
        title: t("goal.title", { name: goal.name }),
        sub: t("goal.sub", { amount: fmt0(goal.target) }),
        href: "/metas",
        tone: "pos",
      });
  }

  for (const cofrinho of savings.cofrinhos) {
    if (cofrinho.target != null && cofrinho.balance >= cofrinho.target) {
      drafts.push({
        id: `cofrinho-${cofrinho.id}`,
        icon: "coin",
        title: t("savingsBox.title", { name: cofrinho.name }),
        sub: t("savingsBox.sub", { amount: fmt0(cofrinho.target) }),
        href: "/cofrinhos",
        tone: "pos",
      });
    }
  }

  const todayMs = todayUtc().getTime();
  for (const debt of debts.pending) {
    if (!debt.dueDate) continue;
    const days = Math.round((new Date(`${debt.dueDate}T00:00:00.000Z`).getTime() - todayMs) / 86_400_000);
    if (days > 7) continue;
    const receiving = debt.kind === "A_RECEBER";
    const when = dueLabel(t, days);
    const amount = fmt0(debt.amount);
    drafts.push({
      id: `debt-${debt.id}`,
      period: debt.dueDate,
      icon: "debt",
      title: receiving
        ? t("debt.receiveTitle", { counterpart: debt.counterpart, when })
        : t("debt.payTitle", { counterpart: debt.counterpart, when }),
      sub: receiving ? t("debt.receiveSub", { amount }) : t("debt.paySub", { amount }),
      href: "/dividas",
      tone: "warn",
    });
  }

  for (const subscription of subscriptions.active) {
    const days = subscription.daysUntil;
    if (subscription.cancelReminder && days <= 7) {
      drafts.push({
        id: `subscription-cancel-${subscription.id}`,
        period: subscription.nextChargeDate,
        icon: "repeat",
        title: t("subscription.cancelTitle", { name: subscription.name }),
        sub: subscription.nextAmount
          ? t("subscription.cancelSubWithAmount", { when: relativeDays(t, days), amount: fmt(subscription.nextAmount) })
          : t("subscription.cancelSub", { when: relativeDays(t, days) }),
        href: "/assinaturas",
        tone: "warn",
      });
    } else if (subscription.overdue) {
      drafts.push({
        id: `subscription-overdue-${subscription.id}`,
        period: subscription.nextChargeDate,
        icon: "repeat",
        title: t("subscription.confirmTitle", { name: subscription.name }),
        sub: t("subscription.confirmSub", { when: relativeDays(t, days) }),
        href: "/assinaturas",
        tone: "warn",
      });
    } else if (days <= 3 && subscription.nextAmount > 0) {
      drafts.push({
        id: `subscription-${subscription.id}`,
        period: subscription.nextChargeDate,
        icon: "repeat",
        title: t("subscription.upcomingTitle", { name: subscription.name, when: relativeDays(t, days) }),
        sub: fmt(subscription.nextAmount),
        href: "/assinaturas",
        tone: "warn",
      });
    }
  }

  const notifiedBills = new Set<string>();
  for (const bill of bills.occurrences) {
    if (bill.kind === "MOVIMENTACAO" || bill.daysUntil > 1 || bill.daysUntil === 0 || notifiedBills.has(bill.entryId))
      continue;
    notifiedBills.add(bill.entryId);
    const receiving = bill.kind === "ENTRADA";
    const overdue = bill.daysUntil < 0;
    const amount = fmt(bill.amount);
    drafts.push({
      id: `bill-${bill.entryId}-${bill.date}`,
      icon: "calendar",
      title: overdue
        ? t(receiving ? "bill.overdueReceiveTitle" : "bill.overdueTitle", { name: bill.description })
        : t(receiving ? "bill.tomorrowReceiveTitle" : "bill.tomorrowTitle", { name: bill.description }),
      sub:
        bill.mode === "AUTO"
          ? t("bill.autoSub", { amount })
          : receiving
            ? t("bill.receiveSub", { amount })
            : t("bill.paySub", { amount }),
      href: "/contas-a-pagar",
      tone: "warn",
    });
  }

  for (const budget of budgets.budgets) {
    if (budget.status === "ok") continue;
    const over = budget.status === "over";
    drafts.push({
      id: `budget-${budget.id}-${budget.status}`,
      period: month,
      icon: "gauge",
      title: over
        ? t("budget.overTitle", { name: budget.categoryName })
        : t("budget.warnTitle", { name: budget.categoryName, pct: Math.floor(budget.pct) }),
      sub: t("budget.sub", { spent: fmt0(budget.spent), limit: fmt0(budget.limit) }),
      href: "/orcamentos",
      tone: "warn",
    });
  }

  return drafts.map(({ period, ...item }) => ({
    ...item,
    key: reminderKey(item.id, period),
    kind: kindOfNotification(item.id),
  }));
}
