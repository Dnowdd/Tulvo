import { getTranslations } from "next-intl/server";
import { Donut } from "@/components/charts/Donut";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { CategorySlice } from "@/lib/dashboard";
import { card, num } from "@/lib/ui";

interface DistribuicaoCardProps {
  categories: CategorySlice[];
}

export async function DistribuicaoCard({ categories }: DistribuicaoCardProps) {
  const t = await getTranslations("dashboard");
  const total = categories.reduce((s, c) => s + c.value, 0);
  return (
    <section className={`${card} h-full`}>
      <CardLabel action={t("categories.reports")} href="/relatorios" icon={<Icon name="bars" size={15} />}>
        {t("categories.title")}
      </CardLabel>
      {categories.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-4 text-center text-[13px] text-muted">
          {t("categories.empty")}
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center gap-5 sm:flex-row sm:items-center xl:flex-col 2xl:flex-row">
          <Donut values={categories.map((c) => c.value)}>
            <span className="text-[11.5px] text-faint">{t("categories.monthSpend")}</span>
            <Money value={total} size={15} weight={650} />
          </Donut>
          <div className="flex w-full min-w-0 flex-1 flex-col gap-1">
            {categories.map((c, i) => (
              <div
                key={c.name ?? "none"}
                className="flex items-center gap-2.5 rounded-[12px] px-2 py-1.25 hover:bg-surface-2"
              >
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: `var(--donut-${i})` }} />
                <span className="min-w-0 flex-1 truncate text-[13px] text-muted">{c.name ?? t("uncategorized")}</span>
                <span className={`${num} text-[13px] font-semibold text-text`}>{Math.round(c.pct)}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
