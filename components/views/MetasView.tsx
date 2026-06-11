import { Ring } from "@/components/charts/Ring";
import { AddBtn } from "@/components/ui/AddBtn";
import { Bar } from "@/components/ui/Bar";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { fmt0 } from "@/lib/format";
import { goals } from "@/lib/finance-data";

export function MetasView() {
  const totalCurrent = goals.reduce((s, g) => s + g.current, 0);
  const totalTarget = goals.reduce((s, g) => s + g.target, 0);
  const avg = (totalCurrent / totalTarget) * 100;
  return (
    <div className="mf-page mf-fade">
      <PageHeader title="Metas" sub="Objetivos financeiros e seu progresso">
        <AddBtn>Nova meta</AddBtn>
      </PageHeader>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
        <Stat label="Total guardado" span={4}>
          <Money value={totalCurrent} size={25} weight={700} display dimOpacity={0.45} />
        </Stat>
        <Stat label="Total dos objetivos" span={4}>
          <Money value={totalTarget} size={25} weight={700} display dimOpacity={0.45} color="var(--muted)" />
        </Stat>
        <Stat label="Progresso médio" span={4} foot={`${goals.length} metas ativas`}>
          <span className="mf-num" style={{ fontSize: 25, fontWeight: 700, color: "var(--accent-soft-text)" }}>{avg.toFixed(0)}%</span>
        </Stat>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
        {goals.map((goal) => {
          const pct = (goal.current / goal.target) * 100;
          const months = Math.ceil((goal.target - goal.current) / goal.monthly);
          return (
            <section className="mf-card" key={goal.name} style={{ gridColumn: "span 4" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16 }}>
                <div style={{ position: "relative", flexShrink: 0 }}>
                  <Ring pct={pct} />
                  <span className="mf-num" style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, color: "var(--text)" }}>{Math.round(pct)}%</span>
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <span className="mf-tag" style={{ color: "var(--accent-soft-text)", background: "var(--accent-soft)" }}>{goal.tag}</span>
                  <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text)", marginTop: 8, lineHeight: 1.2 }}>{goal.name}</div>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginBottom: 4 }}>
                <Money value={goal.current} size={21} weight={700} display dimOpacity={0.45} />
                <span className="mf-num" style={{ fontSize: 13, color: "var(--faint)" }}>/ {fmt0(goal.target)}</span>
              </div>
              <Bar pct={pct} height={7} />

              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--border)" }}>
                <div>
                  <div style={{ fontSize: 11.5, color: "var(--faint)", marginBottom: 3 }}>Aporte mensal</div>
                  <Money value={goal.monthly} size={14} weight={650} />
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 11.5, color: "var(--faint)", marginBottom: 3 }}>Previsão</div>
                  <div style={{ fontSize: 14, fontWeight: 650, color: "var(--text)" }}>{months} {months === 1 ? "mês" : "meses"}</div>
                </div>
              </div>
            </section>
          );
        })}

        <button className="mf-card" style={{ gridColumn: "span 4", alignItems: "center", justifyContent: "center", gap: 12, minHeight: 150, border: "1.5px dashed var(--border-strong)", background: "transparent", boxShadow: "none", cursor: "pointer", fontFamily: "inherit" }}>
          <div className="mf-empty-ic" style={{ width: 48, height: 48, borderRadius: 14 }}>
            <Icon name="target" size={22} />
          </div>
          <span style={{ fontSize: 14.5, fontWeight: 600, color: "var(--text)" }}>Criar nova meta</span>
          <span style={{ fontSize: 12.5, color: "var(--faint)" }}>Defina um valor e um prazo</span>
        </button>
      </div>
    </div>
  );
}
