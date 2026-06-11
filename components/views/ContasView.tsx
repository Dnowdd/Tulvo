import Link from "next/link";
import { Sparkline } from "@/components/charts/Sparkline";
import { AddBtn } from "@/components/ui/AddBtn";
import { Delta } from "@/components/ui/Delta";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { hueColor, hueSoft } from "@/lib/colors";
import { accounts } from "@/lib/finance-data";

export function ContasView() {
  const total = accounts.reduce((s, a) => s + a.balance, 0);
  const reserva = accounts.filter((a) => /Poupan/.test(a.type)).reduce((s, a) => s + a.balance, 0);
  return (
    <div className="mf-page mf-fade">
      <PageHeader title="Contas" sub={`${accounts.length} contas conectadas · sincronizadas hoje`}>
        <button className="mf-btn">
          <Icon name="trend" size={16} />
          Sincronizar
        </button>
        <AddBtn>Adicionar conta</AddBtn>
      </PageHeader>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
        <Stat label="Saldo total" span={4}>
          <Money value={total} size={27} weight={700} display dimOpacity={0.45} />
        </Stat>
        <Stat label="Em reserva / poupança" span={4} foot="Rendendo 100% do CDI">
          <Money value={reserva} size={27} weight={700} display dimOpacity={0.45} />
        </Stat>
        <Stat label="Variação 30 dias" span={4} foot="Entradas − saídas no período">
          <Money value={6460} size={27} weight={700} display dimOpacity={0.45} color="var(--pos)" />
          <Delta pct={2.4} />
        </Stat>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
        {accounts.map((account) => (
          <section className="mf-card" key={account.name} style={{ gridColumn: "span 6" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 13 }}>
              <div style={{ width: 42, height: 42, borderRadius: 12, background: hueSoft(account.hue), color: hueColor(account.hue), display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 14, flexShrink: 0 }}>{account.initial}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15.5, fontWeight: 700, color: "var(--text)" }}>{account.name}</div>
                <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{account.bank} · {account.type}</div>
              </div>
              <button className="mf-iconbtn" style={{ width: 34, height: 34 }}>
                <Icon name="chevron" size={15} />
              </button>
            </div>

            <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, margin: "20px 0 6px" }}>
              <div>
                <div style={{ fontSize: 11.5, color: "var(--faint)", marginBottom: 4, fontWeight: 600, letterSpacing: ".03em", textTransform: "uppercase" }}>Saldo disponível</div>
                <Money value={account.balance} size={26} weight={700} display dimOpacity={0.45} />
              </div>
              <div style={{ paddingBottom: 4 }}>
                <Sparkline data={account.spark} width={120} height={40} color={hueColor(account.hue)} fill />
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--border)" }}>
              <span className="mf-num" style={{ fontSize: 13, color: "var(--faint)", letterSpacing: ".08em" }}>{account.number}</span>
              <span style={{ display: "flex", gap: 8 }}>
                <Link className="mf-link" href="/extrato">Extrato</Link>
                <button className="mf-link">Transferir</button>
              </span>
            </div>
          </section>
        ))}

        <button className="mf-card" style={{ gridColumn: "span 6", alignItems: "center", justifyContent: "center", gap: 12, minHeight: 150, border: "1.5px dashed var(--border-strong)", background: "transparent", boxShadow: "none", cursor: "pointer", color: "var(--muted)", fontFamily: "inherit" }}>
          <div className="mf-empty-ic" style={{ width: 48, height: 48, borderRadius: 14 }}>
            <Icon name="plus" size={22} sw={2} />
          </div>
          <span style={{ fontSize: 14.5, fontWeight: 600, color: "var(--text)" }}>Conectar nova conta</span>
          <span style={{ fontSize: 12.5, color: "var(--faint)" }}>Open Finance · mais de 40 bancos</span>
        </button>
      </div>
    </div>
  );
}
