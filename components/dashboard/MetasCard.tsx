import Link from "next/link";
import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Money } from "@/components/ui/Money";
import { fmt0 } from "@/lib/format";
import { goals } from "@/lib/finance-data";
import { card, cardlet, num } from "@/lib/ui";

export function MetasCard() {
  return (
    <section className={`${card} col-span-7`}>
      <CardLabel action="Nova meta" href="/metas">Metas &amp; cofrinhos</CardLabel>
      <div className="grid flex-1 grid-cols-3 gap-4">
        {goals.map((goal) => {
          const pct = (goal.current / goal.target) * 100;
          return (
            <Link className={`${cardlet} flex flex-col`} key={goal.name} href="/metas">
              <div className="mb-3 flex items-center justify-between">
                <span className="rounded-md bg-accent-soft px-2 py-0.75 text-[10.5px] font-semibold tracking-[0.04em] text-accent-soft-text uppercase">
                  {goal.tag}
                </span>
                <span className={`${num} text-[13px] font-bold text-text`}>{Math.round(pct)}%</span>
              </div>
              <div className="mb-3.5 text-[14.5px] leading-tight font-semibold text-text">{goal.name}</div>
              <div className="flex-1" />
              <Bar pct={pct} />
              <div className="mt-2.5 flex justify-between">
                <Money value={goal.current} size={13} weight={650} />
                <span className={`${num} text-[12.5px] text-faint`}>de {fmt0(goal.target)}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
