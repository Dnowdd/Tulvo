import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/config";
import { todayIso } from "@/lib/dates";
import { fmt } from "@/lib/format";
import { shortDate } from "@/lib/subscription-schedule";
import type { SubscriptionDTO } from "@/lib/subscriptions";

export function useIntroBadge() {
  const t = useTranslations("subscriptions.badges");
  const locale = useLocale() as Locale;
  return (subscription: SubscriptionDTO) => {
    const { introKind, introEndsAt, introAmount } = subscription;
    if (!introKind || !introEndsAt || introEndsAt < todayIso()) return null;
    const date = shortDate(introEndsAt, locale);
    if (introKind === "FREE") return { label: t("freeUntil", { date }), className: "bg-pos-soft text-pos" };
    if (introKind === "PREPAID") {
      return { label: t("paidUntil", { date }), className: "bg-accent-soft text-accent-soft-text" };
    }
    return {
      label: t("priceUntil", { price: fmt(introAmount ?? 0), date }),
      className: "bg-accent-soft text-accent-soft-text",
    };
  };
}

export function initialHue(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}
