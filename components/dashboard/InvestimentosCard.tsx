import Link from "next/link";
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

export function InvestimentosCard({ portfolio }: InvestimentosCardProps) {
  if (portfolio.holdings.length === 0) {
    return (
      <section className={`${card} col-span-12 lg:col-span-5`}>
        <CardLabel action="Carteira" href="/investimentos">
          Investimentos
        </CardLabel>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
          <div className={emptyIc}>
            <Icon name="trend" size={26} sw={1.8} />
          </div>
          <span className="text-[14.5px] font-semibold text-text">Sua carteira está vazia</span>
          <Link className="text-[12.5px] font-semibold text-accent-soft-text hover:underline" href="/investimentos">
            Adicionar ativo
          </Link>
        </div>
      </section>
    );
  }

  const top = portfolio.holdings.slice(0, 5);

  return (
    <section className={`${card} col-span-12 lg:col-span-5`}>
      <CardLabel action="Carteira" href="/investimentos">
        Investimentos
      </CardLabel>
      <div className="mb-3.5 flex items-end gap-3">
        <Money value={portfolio.total} size={28} weight={700} display dimOpacity={0.45} />
        <span className="pb-1">
          <Delta pct={portfolio.dayPct} />
        </span>
      </div>
      <div className="mb-4 flex h-2 gap-0.5 overflow-hidden rounded-[5px]">
        {top.map((h) => (
          <div
            key={h.id}
            style={{ width: `${(h.value / portfolio.total) * 100}%`, background: `var(--donut-${h.donut})` }}
          />
        ))}
      </div>
      <div className="flex flex-col gap-px">
        {top.map((h) => (
          <Link className={row} key={h.id} href="/investimentos">
            <span className="size-2.25 shrink-0 rounded-[3px]" style={{ background: `var(--donut-${h.donut})` }} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13.5px] font-semibold text-text">{h.name}</div>
              <div className="text-[11.5px] text-faint">{h.assetClassLabel}</div>
            </div>
            <Money value={h.value} size={13.5} weight={600} />
            <span
              className={`${num} w-14.5 text-right text-[12.5px] font-semibold ${h.rentPct >= 0 ? "text-pos" : "text-neg"}`}
            >
              {pct(h.rentPct)}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
