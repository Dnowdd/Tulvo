import Link from "next/link";
import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Money } from "@/components/ui/Money";
import type { CreditCardDTO } from "@/lib/cards";
import { fmt0 } from "@/lib/format";
import { card as cardCls, cardlet } from "@/lib/ui";

interface CartoesCardProps {
  cards: CreditCardDTO[];
}

export function CartoesCard({ cards }: CartoesCardProps) {
  return (
    <section className={`${cardCls} col-span-12 md:col-span-6 xl:col-span-4`}>
      <CardLabel action="Gerenciar" href="/cartoes">
        Cartões de crédito
      </CardLabel>
      {cards.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-center text-[13px] text-faint">
          Nenhum cartão cadastrado ainda
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-center gap-3.5">
          {cards.map((card, i) => {
            const pct = card.creditLimit > 0 ? (card.openAmount / card.creditLimit) * 100 : 0;
            return (
              <Link className={cardlet} key={card.id} href="/cartoes">
                <div className="mb-2.75 flex items-center justify-between">
                  <span className="inline-flex items-center gap-2.25">
                    <span className={`flex h-5.25 w-7.5 items-end rounded p-0.75 ${i === 0 ? "bg-accent" : "bg-text"}`}>
                      <span className="h-1.75 w-2.25 rounded-sm bg-white/55" />
                    </span>
                    <span className="text-[13.5px] font-semibold text-text">
                      {card.name} <span className="font-medium text-faint">·· {card.last4 ?? "••••"}</span>
                    </span>
                  </span>
                  <span className="text-[11.5px] text-faint">vence dia {card.dueDay}</span>
                </div>
                <Bar pct={pct} color={pct > 70 ? "var(--neg)" : "var(--accent)"} height={6} />
                <div className="mt-2.25 flex justify-between">
                  <span className="text-[12.5px] text-muted">
                    Fatura <Money value={card.openAmount} size={12.5} weight={600} />
                  </span>
                  <span className="text-[12.5px] text-faint">limite {fmt0(card.creditLimit)}</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
