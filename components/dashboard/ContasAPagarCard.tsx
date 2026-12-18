import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { Locale } from "@/i18n/config";
import type { BillOccurrenceDTO } from "@/lib/bills";
import { fmt } from "@/lib/format";
import { shortDate } from "@/lib/subscription-schedule";
import { card, emptyIc, row } from "@/lib/ui";

interface ContasAPagarCardProps {
  items: BillOccurrenceDTO[];
  remaining: number;
  dueThisWeek: number;
  incomingThisWeek: number;
  hasEntries: boolean;
}

export async function ContasAPagarCard({
  items,
  remaining,
  dueThisWeek,
  incomingThisWeek,
  hasEntries,
}: ContasAPagarCardProps) {
  const t = await getTranslations("dashboard.bills");
  const locale = (await getLocale()) as Locale;
  const header = (
    <CardLabel action={t("action")} href="/contas-a-pagar" icon={<Icon name="calendar" size={15} />}>
      {t("title")}
    </CardLabel>
  );

  if (!hasEntries) {
    return (
      <section className={`${card} h-full`}>
        {header}
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
          <div className={emptyIc}>
            <Icon name="calendar" size={22} sw={1.8} />
          </div>
          <span className="text-[14.5px] font-semibold text-text">{t("empty")}</span>
          <span className="max-w-72 text-[12.5px] leading-relaxed text-muted">{t("emptyHint")}</span>
          <Link className="text-[13px] font-semibold text-accent-soft-text hover:underline" href="/contas-a-pagar">
            {t("create")}
          </Link>
        </div>
      </section>
    );
  }

  const soon = items.some((item) => item.daysUntil <= 7);
  const when = (item: BillOccurrenceDTO) =>
    item.daysUntil < 0
      ? t("overdue")
      : item.daysUntil === 0
        ? t("today")
        : item.daysUntil === 1
          ? t("tomorrow")
          : shortDate(item.date, locale);

  return (
    <section className={`${card} h-full`}>
      {header}
      <div className="flex items-end justify-between gap-3 rounded-[18px] bg-surface-2 px-4 py-3">
        <div className="min-w-0">
          <div className="mb-1 text-[12.5px] text-muted">{t("dueWeek")}</div>
          <Money value={dueThisWeek} size={22} weight={500} display />
        </div>
        {incomingThisWeek > 0 && (
          <span className="mb-1 text-right text-[12px] font-semibold text-pos">
            {t("incoming", { amount: fmt(incomingThisWeek) })}
          </span>
        )}
      </div>
      {!soon && items.length > 0 && <p className="mt-3 text-[12.5px] text-muted">{t("allClear")}</p>}
      <div className="mt-2 flex flex-col gap-px">
        {items.map((item) => {
          const receiving = item.kind === "ENTRADA";
          const moving = item.kind === "MOVIMENTACAO";
          const overdue = item.daysUntil < 0;
          return (
            <Link className={row} key={item.key} href="/contas-a-pagar">
              <span
                className={`flex size-8 flex-none items-center justify-center rounded-full ${receiving ? "bg-pos-soft text-pos" : overdue ? "bg-neg-soft text-neg" : "bg-surface-2 text-muted"}`}
              >
                <Icon name={receiving ? "arrow-down" : moving ? "transfer" : "calendar"} size={14} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium text-text">{item.description}</span>
                <span className={`block text-[12px] ${overdue ? "font-semibold text-neg" : "text-muted"}`}>
                  {when(item)}
                </span>
              </span>
              <Money
                value={receiving || moving ? item.amount : -item.amount}
                size={13.5}
                weight={650}
                color={receiving ? "var(--pos)" : "var(--text)"}
              />
            </Link>
          );
        })}
      </div>
      {remaining > 0 && (
        <Link
          className="mt-auto self-start pt-2 text-[12.5px] font-semibold text-accent-soft-text hover:underline"
          href="/contas-a-pagar"
        >
          {t("more", { count: remaining })}
        </Link>
      )}
    </section>
  );
}
