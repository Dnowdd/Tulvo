import { Bar } from "@/components/ui/Bar";
import { AddBtn } from "@/components/ui/AddBtn";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { fmt0 } from "@/lib/format";
import { cards, user } from "@/lib/finance-data";

export function CartoesView() {
  const totalUsed = cards.reduce((s, c) => s + c.used, 0);
  const totalLimit = cards.reduce((s, c) => s + c.limit, 0);
  const available = totalLimit - totalUsed;
  return (
    <div className="mf-page mf-fade">
      <PageHeader title="Cartões de crédito" sub={`${cards.length} cartões · próximo vencimento em 10 jun`}>
        <AddBtn>Adicionar cartão</AddBtn>
      </PageHeader>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
        <Stat label="Fatura atual" span={4} foot="Soma das faturas abertas">
          <Money value={totalUsed} size={27} weight={700} display dimOpacity={0.45} />
        </Stat>
        <Stat label="Limite disponível" span={4} foot={`de ${fmt0(totalLimit)} no total`}>
          <Money value={available} size={27} weight={700} display dimOpacity={0.45} color="var(--pos)" />
        </Stat>
        <Stat label="Uso do limite" span={4} foot="Recomendado abaixo de 30%">
          <span className="mf-num" style={{ fontSize: 27, fontWeight: 700, color: "var(--text)" }}>{Math.round((totalUsed / totalLimit) * 100)}%</span>
        </Stat>
      </div>

      {cards.map((card) => {
        const pct = (card.used / card.limit) * 100;
        return (
          <section className="mf-card" key={card.name} style={{ gridColumn: "span 12" }}>
            <div style={{ display: "grid", gridTemplateColumns: "300px 1fr", gap: 28 }}>
              <div className="mf-creditcard" style={{ background: `linear-gradient(135deg, oklch(0.48 0.14 ${card.hue}), oklch(0.32 0.1 ${card.hue + 18}))` }}>
                <span className="glow" style={{ width: 130, height: 130, top: -40, right: -30, background: `oklch(0.7 0.16 ${card.hue})` }} />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", position: "relative" }}>
                  <span style={{ width: 38, height: 28, borderRadius: 6, background: "linear-gradient(135deg,rgba(255,255,255,.85),rgba(255,255,255,.5))" }} />
                  <span style={{ fontSize: 14, fontWeight: 700, letterSpacing: ".02em", opacity: 0.95 }}>{card.brand}</span>
                </div>
                <div style={{ position: "relative" }}>
                  <div className="mf-num" style={{ fontSize: 17, letterSpacing: ".18em", fontWeight: 500, opacity: 0.92 }}>•••• •••• •••• {card.last4}</div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: 14 }}>
                    <div>
                      <div style={{ fontSize: 9.5, opacity: 0.7, textTransform: "uppercase", letterSpacing: ".1em" }}>Titular</div>
                      <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: ".03em" }}>{user.name.toUpperCase()}</div>
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, letterSpacing: ".05em" }}>{card.name}</div>
                  </div>
                </div>
              </div>

              <div style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
                  <div style={{ display: "flex", gap: 30 }}>
                    <div>
                      <div className="mf-label">Fatura atual</div>
                      <div style={{ marginTop: 7 }}>
                        <Money value={card.used} size={24} weight={700} display dimOpacity={0.45} />
                      </div>
                    </div>
                    <div>
                      <div className="mf-label">Vencimento</div>
                      <div style={{ marginTop: 9, fontSize: 16, fontWeight: 700, color: "var(--text)" }}>{card.due}</div>
                      <div style={{ fontSize: 12, color: "var(--faint)", marginTop: 2 }}>fecha {card.close}</div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 9 }}>
                    <button className="mf-btn">Ver fatura</button>
                    <button className="mf-btn accent">Pagar fatura</button>
                  </div>
                </div>

                <div style={{ margin: "18px 0 6px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                    <span style={{ fontSize: 12.5, color: "var(--muted)" }}>Limite utilizado · {Math.round(pct)}%</span>
                    <span className="mf-num" style={{ fontSize: 12.5, color: "var(--faint)" }}>{fmt0(card.used)} de {fmt0(card.limit)}</span>
                  </div>
                  <Bar pct={pct} color={pct > 70 ? "var(--neg)" : "var(--accent)"} height={8} />
                </div>

                <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
                  <div className="mf-label" style={{ marginBottom: 8 }}>Últimos lançamentos</div>
                  {card.txns.slice(0, 4).map((tx, i) => (
                    <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "7px 0" }}>
                      <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--text)", flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{tx.desc}</span>
                      <span style={{ fontSize: 12.5, color: "var(--muted)" }}>{tx.cat}</span>
                      <span className="mf-num" style={{ fontSize: 12.5, color: "var(--faint)", width: 52, textAlign: "right" }}>{tx.date}</span>
                      <span style={{ width: 96, textAlign: "right" }}>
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
