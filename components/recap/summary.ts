import type { useTranslations } from "next-intl";
import { monthName } from "@/lib/dates";
import { fmt0 } from "@/lib/format";
import type { Locale } from "@/i18n/config";
import type { RecapData } from "@/lib/recap-types";

export interface SummaryItem {
  key: string;
  label: string;
  value: string;
}

export type RecapTranslator = ReturnType<typeof useTranslations<"recap">>;

export const percent = (value: number, locale: Locale) =>
  new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(value);

export const signedMoney = (value: number) => (value > 0 ? "+" : value < 0 ? "−" : "") + fmt0(Math.abs(value));

export const signedPercent = (value: number, locale: Locale) => (value > 0 ? "+" : "") + percent(value, locale);

export function categoryName(name: string | null, t: RecapTranslator) {
  return name ?? t("cards.categories.uncategorized");
}

export function summaryItems(recap: RecapData, hidden: boolean, t: RecapTranslator, locale: Locale): SummaryItem[] {
  const items: (SummaryItem | null)[] = [];
  const top = recap.categories[0];
  const favorite = recap.favoriteMerchant;
  const rate = recap.totals.savingsRate;
  const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
  if (hidden) {
    items.push(rate != null ? { key: "rate", label: t("cards.summary.rate"), value: percent(rate, locale) } : null);
    items.push(
      top
        ? {
            key: "top",
            label: t("cards.summary.topCategory"),
            value: t("cards.summary.shareOf", { name: categoryName(top.name, t), share: percent(top.share, locale) }),
          }
        : null,
    );
    items.push(
      recap.mostMonth != null
        ? {
            key: "month",
            label: t("cards.summary.busiestMonth"),
            value: capitalize(monthName(recap.mostMonth, locale)),
          }
        : null,
    );
    items.push(
      favorite
        ? {
            key: "favorite",
            label: t("cards.summary.favorite"),
            value: t("cards.summary.visitsOf", {
              name: favorite.merchant.name,
              visits: t("cards.merchants.visits", { count: favorite.visits }),
            }),
          }
        : null,
    );
    items.push(
      recap.netWorth?.changePct != null
        ? {
            key: "net",
            label: t("cards.summary.netWorth"),
            value: signedPercent(recap.netWorth.changePct, locale),
          }
        : null,
    );
    items.push(
      recap.goalsReached.length
        ? { key: "goals", label: t("cards.summary.goals"), value: String(recap.goalsReached.length) }
        : null,
    );
  } else {
    items.push({ key: "spent", label: t("cards.summary.spent"), value: fmt0(recap.totals.spent) });
    items.push(
      recap.totals.saved > 0 ? { key: "kept", label: t("cards.summary.kept"), value: fmt0(recap.totals.saved) } : null,
    );
    items.push(rate != null ? { key: "rate", label: t("cards.summary.rate"), value: percent(rate, locale) } : null);
    items.push(top ? { key: "top", label: t("cards.summary.topCategory"), value: categoryName(top.name, t) } : null);
    items.push(
      favorite ? { key: "favorite", label: t("cards.summary.favorite"), value: favorite.merchant.name } : null,
    );
    items.push(
      recap.netWorth
        ? { key: "net", label: t("cards.summary.netWorth"), value: signedMoney(recap.netWorth.change) }
        : null,
    );
  }
  return items.filter((item): item is SummaryItem => item != null).slice(0, 6);
}
