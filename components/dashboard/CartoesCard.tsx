import Link from "next/link";
import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Money } from "@/components/ui/Money";
import { fmt0 } from "@/lib/format";
import { cards } from "@/lib/finance-data";
import { card as cardCls, cardlet } from "@/lib/ui";

export function CartoesCard() {
  return (
    <section className={`${cardCls} col-span-4`}>
      <CardLabel action="Gerenciar" href="/cartoes">Cartões de crédito</CardLabel>
      <div className="flex flex-1 flex-col justify-center gap-3.5">
        {cards.map((card, i) => {
          const pct = (card.used / card.limit) * 100;
          return (
            <Link className={cardlet} key={card.name} href="/cartoes">
              <div className="mb-2.75 flex items-center justify-between">
                <span className="inline-flex items-center gap-2.25">
                  <span className={`flex h-5.25 w-7.5 items-end rounded p-0.75 ${i === 0 ? "bg-accent" : "bg-text"}`}>
                    <span className="h-1.75 w-2.25 rounded-sm bg-white/55" />
                  </span>
                  <span className="text-[13.5px] font-semibold text-text">
                    {card.name} <span className="font-medium text-faint">·· {card.last4}</span>
                  </span>
                </span>
                <span className="text-[11.5px] text-faint">vence {card.due}</span>
              </div>
              <Bar pct={pct} color={pct > 70 ? "var(--neg)" : "var(--accent)"} height={6} />
              <div className="mt-2.25 flex justify-between">
                <span className="text-[12.5px] text-muted">
                  Fatura <Money value={card.used} size={12.5} weight={600} />
                </span>
                <span className="text-[12.5px] text-faint">limite {fmt0(card.limit)}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
