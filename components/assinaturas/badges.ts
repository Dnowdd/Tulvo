import { todayIso } from "@/lib/dates";
import { fmt } from "@/lib/format";
import { shortDate } from "@/lib/subscription-schedule";
import type { SubscriptionDTO } from "@/lib/subscriptions";

export function introBadge(subscription: SubscriptionDTO) {
  const { introKind, introEndsAt, introAmount } = subscription;
  if (!introKind || !introEndsAt || introEndsAt < todayIso()) return null;
  if (introKind === "FREE") return { label: `Grátis até ${shortDate(introEndsAt)}`, className: "bg-pos-soft text-pos" };
  if (introKind === "PREPAID") {
    return { label: `Pago até ${shortDate(introEndsAt)}`, className: "bg-accent-soft text-accent-soft-text" };
  }
  return {
    label: `${fmt(introAmount ?? 0)} até ${shortDate(introEndsAt)}`,
    className: "bg-accent-soft text-accent-soft-text",
  };
}

export function initialHue(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}
