import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { statusBar, statusTag, statusText } from "@/components/orcamentos/status";
import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { BudgetDTO } from "@/lib/budgets";
import { fmt0 } from "@/lib/format";
import { card, cardlet, emptyIc, num } from "@/lib/ui";

interface OrcamentosCardProps {
  budgets: BudgetDTO[];
  total: number;
}

export async function OrcamentosCard({ budgets, total }: OrcamentosCardProps) {
  const t = await getTranslations("dashboard.budgets");
  const header = (
    <CardLabel action={t("action")} href="/orcamentos" icon={<Icon name="gauge" size={15} />}>
      {t("title")}
    </CardLabel>
  );

  if (budgets.length === 0) {
    return (
      <section className={`${card} @container h-full`}>
        {header}
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-4 text-center @2xl:flex-row @2xl:justify-start @2xl:rounded-[18px] @2xl:bg-surface-2 @2xl:p-3.5 @2xl:text-left">
          <div className={`${emptyIc} shrink-0`}>
            <Icon name="gauge" size={24} sw={1.8} />
          </div>
          <div className="flex min-w-0 flex-col gap-1 @2xl:flex-1">
            <span className="text-[14.5px] font-semibold text-text">{t("empty")}</span>
            <span className="max-w-80 text-[12.5px] leading-relaxed text-muted @2xl:max-w-none">{t("emptyHint")}</span>
          </div>
          <Link
            className="shrink-0 text-[13px] font-semibold text-accent-soft-text hover:underline @2xl:px-2"
            href="/orcamentos"
          >
            {t("create")}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className={`${card} @container h-full`}>
      {header}
      <div className="grid flex-1 auto-rows-fr gap-2 @2xl:grid-cols-3">
        {budgets.map((budget) => (
          <Link className={`${cardlet} flex flex-col justify-between`} key={budget.id} href="/orcamentos">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-semibold text-text">{budget.categoryName}</div>
                <div className={`text-[12px] font-medium ${statusText[budget.status]}`}>
                  {budget.remaining >= 0
                    ? t("remaining", { amount: fmt0(budget.remaining) })
                    : t("over", { amount: fmt0(-budget.remaining) })}
                </div>
              </div>
              <span className={`${num} rounded-full px-2 py-0.5 text-[12px] font-bold ${statusTag[budget.status]}`}>
                {Math.round(budget.pct)}%
              </span>
            </div>
            <Bar pct={budget.pct} color={statusBar[budget.status]} />
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <Money value={budget.spent} size={13.5} weight={600} />
              <span className={`${num} text-[12px] text-faint`}>{t("ofLimit", { limit: fmt0(budget.limit) })}</span>
            </div>
          </Link>
        ))}
      </div>
      {total > budgets.length && (
        <Link
          className="mt-3 self-start text-[12.5px] font-semibold text-accent-soft-text hover:underline"
          href="/orcamentos"
        >
          {t("more", { count: total - budgets.length })}
        </Link>
      )}
    </section>
  );
}
