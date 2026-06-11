import { Bar } from "@/components/ui/Bar";
import { AddBtn } from "@/components/ui/AddBtn";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { fmt0 } from "@/lib/format";
import { cards, user } from "@/lib/finance-data";
import { btn, btnAccent, card as cardCls, label, num, page, statGrid } from "@/lib/ui";

export function CartoesView() {
  const totalUsed = cards.reduce((s, c) => s + c.used, 0);
  const totalLimit = cards.reduce((s, c) => s + c.limit, 0);
  const available = totalLimit - totalUsed;
  return (
    <div className={page}>
      <PageHeader title="Cartões de crédito" sub={`${cards.length} cartões · próximo vencimento em 10 jun`}>
        <AddBtn>Adicionar cartão</AddBtn>
      </PageHeader>

      <div className={statGrid}>
        <Stat label="Fatura atual" span={4} foot="Soma das faturas abertas">
          <Money value={totalUsed} size={27} weight={700} display dimOpacity={0.45} />
        </Stat>
        <Stat label="Limite disponível" span={4} foot={`de ${fmt0(totalLimit)} no total`}>
          <Money value={available} size={27} weight={700} display dimOpacity={0.45} color="var(--pos)" />
        </Stat>
        <Stat label="Uso do limite" span={4} foot="Recomendado abaixo de 30%">
          <span className={`${num} text-[27px] font-bold text-text`}>{Math.round((totalUsed / totalLimit) * 100)}%</span>
        </Stat>
      </div>

      {cards.map((card) => {
        const pct = (card.used / card.limit) * 100;
        return (
          <section className={`${cardCls} col-span-12`} key={card.name}>
            <div className="grid grid-cols-[300px_1fr] gap-7">
              <div
                className="relative flex min-h-[172px] flex-col justify-between overflow-hidden rounded-2xl p-5 text-white shadow-card"
                style={{ background: `linear-gradient(135deg, oklch(0.48 0.14 ${card.hue}), oklch(0.32 0.1 ${card.hue + 18}))` }}
              >
                <span
                  className="absolute -top-10 -right-7.5 size-[130px] rounded-full opacity-55 blur-[30px]"
                  style={{ background: `oklch(0.7 0.16 ${card.hue})` }}
                />
                <div className="relative flex items-start justify-between">
                  <span className="h-7 w-9.5 rounded-md bg-[linear-gradient(135deg,rgba(255,255,255,.85),rgba(255,255,255,.5))]" />
                  <span className="text-sm font-bold tracking-[0.02em] opacity-95">{card.brand}</span>
                </div>
                <div className="relative">
                  <div className={`${num} text-[17px] font-medium tracking-[0.18em] opacity-92`}>•••• •••• •••• {card.last4}</div>
                  <div className="mt-3.5 flex items-end justify-between">
                    <div>
                      <div className="text-[9.5px] tracking-[0.1em] uppercase opacity-70">Titular</div>
                      <div className="text-[13px] font-semibold tracking-[0.03em]">{user.name.toUpperCase()}</div>
                    </div>
                    <div className="text-[13.5px] font-bold tracking-[0.05em]">{card.name}</div>
                  </div>
                </div>
              </div>

              <div className="flex min-w-0 flex-col">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex gap-7.5">
                    <div>
                      <div className={label}>Fatura atual</div>
                      <div className="mt-1.75">
                        <Money value={card.used} size={24} weight={700} display dimOpacity={0.45} />
                      </div>
                    </div>
                    <div>
                      <div className={label}>Vencimento</div>
                      <div className="mt-2.25 text-base font-bold text-text">{card.due}</div>
                      <div className="mt-0.5 text-xs text-faint">fecha {card.close}</div>
                    </div>
                  </div>
                  <div className="flex gap-2.25">
                    <button className={btn}>Ver fatura</button>
                    <button className={btnAccent}>Pagar fatura</button>
                  </div>
                </div>

                <div className="mt-4.5 mb-1.5">
                  <div className="mb-2 flex justify-between">
                    <span className="text-[12.5px] text-muted">Limite utilizado · {Math.round(pct)}%</span>
                    <span className={`${num} text-[12.5px] text-faint`}>{fmt0(card.used)} de {fmt0(card.limit)}</span>
                  </div>
                  <Bar pct={pct} color={pct > 70 ? "var(--neg)" : "var(--accent)"} height={8} />
                </div>

                <div className="mt-3.5 border-t border-border pt-3">
                  <div className={`${label} mb-2`}>Últimos lançamentos</div>
                  {card.txns.slice(0, 4).map((tx, i) => (
                    <div key={i} className="flex items-center gap-3 py-1.75">
                      <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-text">{tx.desc}</span>
                      <span className="text-[12.5px] text-muted">{tx.cat}</span>
                      <span className={`${num} w-13 text-right text-[12.5px] text-faint`}>{tx.date}</span>
                      <span className="w-24 text-right">
                        <Money value={tx.amount} size={13.5} weight={650} />
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
