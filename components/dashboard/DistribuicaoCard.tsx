import { CardLabel } from "@/components/ui/CardLabel";
import { Money } from "@/components/ui/Money";
import type { CategorySlice } from "@/lib/dashboard";
import { card, num } from "@/lib/ui";

interface DistribuicaoCardProps {
  categories: CategorySlice[];
}

export function DistribuicaoCard({ categories }: DistribuicaoCardProps) {
  const total = categories.reduce((s, c) => s + c.value, 0);
  const size = 130;
  const thickness = 15;
  const r = (size - thickness) / 2;
  const circ = 2 * Math.PI * r;
  const gap = circ * 0.012;
  const segments: { len: number; offset: number }[] = [];
  let acc = 0;
  for (const c of categories) {
    const len = (c.value / total) * circ;
    segments.push({ len, offset: acc });
    acc += len;
  }

  return (
    <section className={`${card} col-span-12 xl:col-span-4`}>
      <CardLabel action="Categorias" href="/relatorios">
        Gastos por categoria
      </CardLabel>
      {categories.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-center text-[13px] text-faint">
          Nenhum gasto categorizado neste mês ainda
        </div>
      ) : (
        <div className="flex flex-1 items-center gap-4.5">
          <div className="relative shrink-0">
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="block">
              <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
                <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={thickness} />
                {segments.map((s, i) => (
                  <circle
                    key={i}
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill="none"
                    stroke={`var(--donut-${i})`}
                    strokeWidth={thickness}
                    strokeDasharray={`${Math.max(0, s.len - gap)} ${circ - Math.max(0, s.len - gap)}`}
                    strokeDashoffset={-s.offset}
                  />
                ))}
              </g>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[11px] text-faint">Gasto</span>
              <Money value={total} size={15} weight={700} />
            </div>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-[8.5px]">
            {categories.map((c, i) => (
              <div key={c.name} className="flex items-center gap-2">
                <span className="size-2.25 shrink-0 rounded-[3px]" style={{ background: `var(--donut-${i})` }} />
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted">{c.name}</span>
                <span className={`${num} text-[12.5px] font-semibold text-text`}>{Math.round(c.pct)}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
