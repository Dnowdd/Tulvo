import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { CreditCardDTO } from "@/lib/cards";
import { fmt0 } from "@/lib/format";
import { card as cardCls, cardlet } from "@/lib/ui";

interface CartoesCardProps {
  cards: CreditCardDTO[];
}

export async function CartoesCard({ cards }: CartoesCardProps) {
  const t = await getTranslations("dashboard.cards");
  const open = cards.reduce((sum, c) => sum + c.openAmount, 0);
  return (
    <section className={`${cardCls} h-full`}>
      <CardLabel action={t("manage")} href="/cartoes" icon={<Icon name="card" size={15} />}>
        {t("title")}
      </CardLabel>
      {cards.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-4 text-center text-[13px] text-muted">
          {t("empty")}
          <Link className="font-semibold text-accent-soft-text hover:underline" href="/cartoes">
            {t("add")}
          </Link>
        </div>
      ) : (
        <>
          <div className="mb-3">
            <Money value={open} size={30} weight={400} display />
            <div className="mt-0.5 text-[12.5px] text-faint">{t("openInvoices")}</div>
          </div>
          <div className="flex flex-1 flex-col justify-end gap-2">
            {cards.slice(0, 3).map((card, i) => {
              const pct = card.creditLimit > 0 ? (card.openAmount / card.creditLimit) * 100 : 0;
              return (
                <Link className={cardlet} key={card.id} href="/cartoes">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-6 w-8.5 flex-none items-end rounded-[6px] p-1 ${i === 0 ? "bg-accent" : "bg-series"}`}
                      >
                        <span className="h-1.5 w-2.5 rounded-[2px] bg-white/60" />
                      </span>
                      <span className="truncate text-[13.5px] font-semibold text-text">
                        {card.name} <span className="font-medium text-faint">•• {card.last4 ?? "••••"}</span>
                      </span>
                    </span>
                    <span className="flex-none text-[11.5px] text-faint">{t("dueDay", { day: card.dueDay })}</span>
                  </div>
                  <Bar
                    pct={pct}
                    color={pct > 70 ? "var(--neg)" : i === 0 ? "var(--accent)" : "var(--series)"}
                    height={8}
                    hatch
                  />
                  <div className="mt-2 flex justify-between text-[12px]">
                    <Money value={card.openAmount} size={12.5} weight={600} />
                    <span className="text-faint">{t("ofLimit", { limit: fmt0(card.creditLimit) })}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
