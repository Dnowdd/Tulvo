import type { IconName } from "@/components/ui/Icon";
import { getCofrinhos } from "@/lib/cofrinhos";
import { getCreditCards } from "@/lib/cards";
import { getDebts } from "@/lib/debts";
import { todayUtc } from "@/lib/dates";
import { fmt, fmt0 } from "@/lib/format";
import { getGoals } from "@/lib/goals";
import { relativeDays } from "@/lib/subscription-schedule";
import { getSubscriptions } from "@/lib/subscriptions";

export interface AppNotification {
  id: string;
  icon: IconName;
  title: string;
  sub: string;
  href: string;
  tone: "warn" | "pos";
}

function daysUntilDue(dueDay: number): number {
  const now = todayUtc();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const due = new Date(Date.UTC(y, dueDay < d ? m + 1 : m, dueDay));
  return Math.round((due.getTime() - now.getTime()) / 86_400_000);
}

export async function getNotifications(userId: string): Promise<AppNotification[]> {
  const [cards, goals, savings, debts, subscriptions] = await Promise.all([
    getCreditCards(userId),
    getGoals(userId),
    getCofrinhos(userId),
    getDebts(userId),
    getSubscriptions(userId),
  ]);
  const items: AppNotification[] = [];

  for (const card of cards) {
    if (card.openAmount <= 0) continue;
    const days = daysUntilDue(card.dueDay);
    if (days > 7) continue;
    const when = days <= 0 ? "vence hoje" : days === 1 ? "vence amanhã" : `vence em ${days} dias`;
    items.push({
      id: `card-${card.id}`,
      icon: "card",
      title: `Fatura ${card.name} ${when}`,
      sub: `${fmt0(card.openAmount)} em aberto`,
      href: "/cartoes",
      tone: "warn",
    });
  }

  for (const goal of goals.goals) {
    if (goal.done)
      items.push({
        id: `goal-${goal.id}`,
        icon: "target",
        title: `Meta atingida: ${goal.name}`,
        sub: `Você alcançou ${fmt0(goal.target)}`,
        href: "/metas",
        tone: "pos",
      });
  }

  for (const cofrinho of savings.cofrinhos) {
    if (cofrinho.target != null && cofrinho.balance >= cofrinho.target) {
      items.push({
        id: `cofrinho-${cofrinho.id}`,
        icon: "coin",
        title: `Cofrinho completo: ${cofrinho.name}`,
        sub: `Meta de ${fmt0(cofrinho.target)} atingida`,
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
    const when =
      days < 0 ? "venceu" : days === 0 ? "vence hoje" : days === 1 ? "vence amanhã" : `vence em ${days} dias`;
    items.push({
      id: `debt-${debt.id}`,
      icon: "debt",
      title: `${receiving ? "Receber de" : "Pagar"} ${debt.counterpart} — ${when}`,
      sub: `${fmt0(debt.amount)} ${receiving ? "a receber" : "a pagar"}`,
      href: "/dividas",
      tone: "warn",
    });
  }

  for (const subscription of subscriptions.active) {
    const days = subscription.daysUntil;
    if (subscription.cancelReminder && days <= 7) {
      items.push({
        id: `subscription-cancel-${subscription.id}`,
        icon: "repeat",
        title: `Cancelar ${subscription.name}`,
        sub: `Cobra ${relativeDays(days)}${subscription.nextAmount ? ` · ${fmt(subscription.nextAmount)}` : ""}`,
        href: "/assinaturas",
        tone: "warn",
      });
    } else if (subscription.overdue) {
      items.push({
        id: `subscription-overdue-${subscription.id}`,
        icon: "repeat",
        title: `Confirme a cobrança de ${subscription.name}`,
        sub: `Prevista ${relativeDays(days)}`,
        href: "/assinaturas",
        tone: "warn",
      });
    } else if (days <= 3 && subscription.nextAmount > 0) {
      items.push({
        id: `subscription-${subscription.id}`,
        icon: "repeat",
        title: `${subscription.name} cobra ${relativeDays(days)}`,
        sub: fmt(subscription.nextAmount),
        href: "/assinaturas",
        tone: "warn",
      });
    }
  }

  return items;
}
