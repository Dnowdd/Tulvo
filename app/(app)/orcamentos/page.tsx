import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { OrcamentosView } from "@/components/views/OrcamentosView";
import type { Locale } from "@/i18n/config";
import { compareMonths, monthBounds, monthKey, parseMonthKey, shiftMonth } from "@/lib/budget-math";
import { currentMonth, getBudgetCategoryOptions, getBudgets } from "@/lib/budgets";
import { monthRange } from "@/lib/dates";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("budgets");
  return { title: t("meta.title") };
}

export default async function OrcamentosPage({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  const [user, query, locale] = await Promise.all([requireUser(), searchParams, getLocale()]);
  const today = currentMonth();
  const raw = Array.isArray(query.mes) ? query.mes[0] : query.mes;
  const parsed = parseMonthKey(raw, today);
  const month = compareMonths(parsed, today) > 0 ? today : parsed;
  const [data, categories] = await Promise.all([getBudgets(user.id, month), getBudgetCategoryOptions(user.id)]);
  const label = monthRange(monthBounds(month).start, locale as Locale).label;
  const isCurrent = compareMonths(month, today) === 0;

  return (
    <OrcamentosView
      data={data}
      categories={categories}
      monthLabel={label.charAt(0).toUpperCase() + label.slice(1)}
      prevKey={monthKey(shiftMonth(month, -1))}
      nextKey={isCurrent ? null : monthKey(shiftMonth(month, 1))}
      isCurrent={isCurrent}
    />
  );
}
