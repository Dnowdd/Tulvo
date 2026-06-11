import { CardLabel } from "@/components/ui/CardLabel";
import { Delta } from "@/components/ui/Delta";
import { Money } from "@/components/ui/Money";
import { pct } from "@/lib/format";
import { investmentsOverview } from "@/lib/finance-data";
import { card, num, row } from "@/lib/ui";

export function InvestimentosCard() {
  const inv = investmentsOverview;
  return (
    <section className={`${card} col-span-5`}>
      <CardLabel action="Carteira" href="/investimentos">Investimentos</CardLabel>
      <div className="mb-3.5 flex items-end gap-3">
        <Money value={inv.total} size={28} weight={700} display dimOpacity={0.45} />
        <span className="pb-1">
          <Delta pct={inv.deltaPct} />
        </span>
      </div>
      <div className="mb-4 flex h-2 gap-0.5 overflow-hidden rounded-[5px]">
        {inv.holdings.map((h, i) => (
          <div key={i} style={{ width: `${(h.value / inv.total) * 100}%`, background: `var(--donut-${i})` }} />
        ))}
      </div>
      <div className="flex flex-col gap-px">
        {inv.holdings.map((h, i) => (
          <div className={row} key={h.name}>
            <span className="size-2.25 shrink-0 rounded-[3px]" style={{ background: `var(--donut-${i})` }} />
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-semibold text-text">{h.name}</div>
              <div className="text-[11.5px] text-faint">{h.type}</div>
            </div>
            <Money value={h.value} size={13.5} weight={600} />
            <span className={`${num} w-14.5 text-right text-[12.5px] font-semibold ${h.change >= 0 ? "text-pos" : "text-neg"}`}>
              {pct(h.change)}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
