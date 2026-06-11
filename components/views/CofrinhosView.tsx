import { AddBtn } from "@/components/ui/AddBtn";
import { Bar } from "@/components/ui/Bar";
import { BoxIcon } from "@/components/ui/BoxIcon";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { hueColor, hueSoft } from "@/lib/colors";
import { fmt0 } from "@/lib/format";
import { cofrinhos } from "@/lib/finance-data";

export function CofrinhosView() {
  const total = cofrinhos.reduce((s, c) => s + c.balance, 0);
  const monthlyYield = total * (0.1075 / 12);
  return (
    <div className="mf-page mf-fade">
      <PageHeader title="Cofrinhos" sub="Reservas separadas, rendendo automaticamente">
        <AddBtn>Novo cofrinho</AddBtn>
      </PageHeader>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
        <Stat label="Total reservado" span={4}>
          <Money value={total} size={25} weight={700} display dimOpacity={0.45} />
        </Stat>
        <Stat label="Rendimento estimado" span={4} foot="Projeção para este mês">
          <Money value={monthlyYield} size={25} weight={700} display dimOpacity={0.45} color="var(--pos)" />
        </Stat>
        <Stat label="Cofrinhos ativos" span={4} foot="Todos rendendo 100% do CDI">
          <span className="mf-num" style={{ fontSize: 25, fontWeight: 700, color: "var(--text)" }}>{cofrinhos.length}</span>
        </Stat>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
        {cofrinhos.map((cofrinho) => {
          const pct = cofrinho.target ? (cofrinho.balance / cofrinho.target) * 100 : null;
          return (
            <section className="mf-card" key={cofrinho.name} style={{ gridColumn: "span 6" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 13 }}>
                <div style={{ width: 44, height: 44, borderRadius: 13, background: hueSoft(cofrinho.hue), color: hueColor(cofrinho.hue), display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <BoxIcon name={cofrinho.icon} size={21} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15.5, fontWeight: 700, color: "var(--text)" }}>{cofrinho.name}</div>
                  <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{cofrinho.rule}</div>
                </div>
                <span className="mf-tag" style={{ color: "var(--pos)", background: "var(--pos-soft)" }}>{cofrinho.yield}</span>
              </div>

              <div style={{ display: "flex", alignItems: "baseline", gap: 8, margin: "18px 0 10px" }}>
                <Money value={cofrinho.balance} size={24} weight={700} display dimOpacity={0.45} />
                {cofrinho.target && <span className="mf-num" style={{ fontSize: 13, color: "var(--faint)" }}>de {fmt0(cofrinho.target)}</span>}
              </div>
              {pct != null ? (
                <Bar pct={pct} color={hueColor(cofrinho.hue)} height={7} />
              ) : (
                <div style={{ fontSize: 12.5, color: "var(--faint)" }}>Sem meta definida · guarda automaticamente</div>
              )}

              <div style={{ display: "flex", gap: 9, marginTop: 16 }}>
                <button className="mf-btn accent" style={{ flex: 1, justifyContent: "center" }}>
                  <Icon name="plus" size={15} sw={2.1} />
                  Guardar
                </button>
                <button className="mf-btn" style={{ flex: 1, justifyContent: "center" }}>
                  <Icon name="arrow" size={15} />
                  Resgatar
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
