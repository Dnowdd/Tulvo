import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AllocationBar } from "@/components/charts/AllocationBar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Delta } from "@/components/ui/Delta";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { pct } from "@/lib/format";
import type { PortfolioData } from "@/lib/investments";
import { card, emptyIc, num, row } from "@/lib/ui";

interface InvestimentosCardProps {
  portfolio: PortfolioData;
}

export async function InvestimentosCard({ portfolio }: InvestimentosCardProps) {
  const t = await getTranslations("dashboard.investments");
  const header = (
    <CardLabel action={t("action")} href="/investimentos" icon={<Icon name="trend" size={15} />}>
      {t("title")}
    </CardLabel>
  );

  if (portfolio.holdings.length === 0) {
    return (
      <section className={`${card} h-full`}>
        {header}
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
          <div className={emptyIc}>
            <Icon name="trend" size={24} sw={1.8} />
          </div>
          <span className="text-[14.5px] font-semibold text-text">{t("empty")}</span>
          <Link className="text-[13px] font-semibold text-accent-soft-text hover:underline" href="/investimentos">
            {t("add")}
          </Link>
        </div>
      </section>
    );
  }

  const top = portfolio.holdings.slice(0, 5);

  return (
    <section className={`${card} h-full`}>
      {header}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Money value={portfolio.total} size={30} weight={400} display />
        <span className="pb-1">
          <Delta pct={portfolio.dayPct} />
        </span>
      </div>
      <div className="mb-4">
        <AllocationBar
          parts={top.map((h) => ({
            id: h.id,
            pct: (h.value / portfolio.total) * 100,
            color: `var(--donut-${h.donut})`,
          }))}
        />
      </div>
      <div className="flex flex-col gap-px">
        {top.map((h) => (
          <Link className={row} key={h.id} href="/investimentos">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: `var(--donut-${h.donut})` }} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13.5px] font-semibold text-text">{h.name}</div>
              <div className="text-[12px] text-faint">{h.assetClassLabel}</div>
            </div>
            <Money value={h.value} size={13.5} weight={600} />
            <span
              className={`${num} w-15 rounded-full py-0.5 text-center text-[12px] font-semibold ${h.rentPct >= 0 ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg"}`}
            >
              {pct(h.rentPct)}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
