"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Stat } from "@/components/ui/Stat";
import { categoryDot } from "@/lib/colors";
import { allAccounts, allCategories, statement, type StatementEntry } from "@/lib/finance-data";

const ALL_CATEGORIES = "Todas as categorias";
const ALL_ACCOUNTS = "Todas as contas";

type TypeFilter = "Tudo" | "Entradas" | "Saídas";

const typeOptions = (["Tudo", "Entradas", "Saídas"] as const).map((value) => ({ value, label: value }));

interface DayGroup {
  day: string;
  wd: string;
  items: StatementEntry[];
}

export function ExtratoView() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState(ALL_CATEGORIES);
  const [acct, setAcct] = useState(ALL_ACCOUNTS);
  const [type, setType] = useState<TypeFilter>("Tudo");

  const rows = statement.filter((t) => {
    if (q && !`${t.desc} ${t.cat} ${t.acct}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (cat !== ALL_CATEGORIES && t.cat !== cat) return false;
    if (acct !== ALL_ACCOUNTS && t.acct !== acct) return false;
    if (type === "Entradas" && t.amount < 0) return false;
    if (type === "Saídas" && t.amount > 0) return false;
    return true;
  });

  const income = rows.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const expense = rows.filter((t) => t.amount < 0 && t.kind !== "move").reduce((s, t) => s + t.amount, 0);
  const net = rows.reduce((s, t) => s + t.amount, 0);

  const groups: DayGroup[] = [];
  rows.forEach((t) => {
    const last = groups[groups.length - 1];
    if (last && last.day === t.day) last.items.push(t);
    else groups.push({ day: t.day, wd: t.wd, items: [t] });
  });

  return (
    <div className="mf-page mf-fade">
      <PageHeader title="Extrato" sub={`${rows.length} lançamentos · junho de 2026`}>
        <button className="mf-btn">
          <Icon name="bars" size={16} />
          Exportar
        </button>
        <button className="mf-btn accent">
          <Icon name="plus" size={16} sw={2.1} />
          Lançar manual
        </button>
      </PageHeader>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
        <Stat label="Entradas" span={4}>
          <Money value={income} size={25} weight={700} display dimOpacity={0.45} color="var(--pos)" />
        </Stat>
        <Stat label="Saídas" span={4}>
          <Money value={expense} size={25} weight={700} display dimOpacity={0.45} color="var(--neg)" />
        </Stat>
        <Stat label="Resultado do período" span={4}>
          <Money value={net} size={25} weight={700} display dimOpacity={0.45} color={net >= 0 ? "var(--pos)" : "var(--text)"} />
        </Stat>
      </div>

      <section className="mf-card" style={{ gridColumn: "span 12", gap: 0 }}>
        <div className="mf-filters" style={{ paddingBottom: 16, marginBottom: 6, borderBottom: "1px solid var(--border)" }}>
          <label className="mf-search foc" style={{ width: 280, flex: "0 0 auto" }}>
            <Icon name="search" size={16} />
            <input placeholder="Buscar lançamento…" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <Select value={cat} options={[ALL_CATEGORIES, ...allCategories]} onChange={setCat} icon="grid" />
          <Select value={acct} options={[ALL_ACCOUNTS, ...allAccounts]} onChange={setAcct} icon="wallet" />
          <div style={{ flex: 1 }} />
          <Segmented value={type} options={typeOptions} onChange={setType} />
        </div>

        {groups.length === 0 && (
          <div style={{ padding: "48px 0", textAlign: "center", color: "var(--muted)", fontSize: 14 }}>
            Nenhum lançamento encontrado com esses filtros.
          </div>
        )}

        {groups.map((group) => {
          const dayTotal = group.items.reduce((s, t) => s + t.amount, 0);
          return (
            <div key={group.day}>
              <div className="mf-day">
                <span className="mf-day-label">{group.day}</span>
                <span className="mf-day-wd">{group.wd}</span>
                <span className="mf-day-tot">
                  <Money value={dayTotal} size={12.5} weight={600} color={dayTotal >= 0 ? "var(--pos)" : "var(--muted)"} />
                </span>
              </div>
              {group.items.map((t, i) => (
                <div className="mf-tx mf-tx-row" key={i} style={{ gridTemplateColumns: "minmax(0,2.4fr) 1.1fr 1fr 1fr" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                    <span className="mf-txico" style={{ color: t.kind === "in" ? "var(--pos)" : t.kind === "move" ? "var(--accent)" : "var(--muted)" }}>
                      <Icon name={t.kind === "in" ? "arrow" : t.kind === "move" ? "trend" : "card"} size={15} />
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 600, color: "var(--text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.desc}</span>
                  </div>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 3, background: categoryDot[t.cat] || "var(--faint)", flexShrink: 0 }} />
                    <span style={{ fontSize: 13, color: "var(--muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.cat}</span>
                  </span>
                  <span style={{ fontSize: 13, color: "var(--muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.acct}</span>
                  <span style={{ textAlign: "right" }}>
                    <Money value={t.amount} size={14} weight={650} color={t.amount > 0 ? "var(--pos)" : "var(--text)"} />
                  </span>
                </div>
              ))}
            </div>
          );
        })}
      </section>
    </div>
  );
}
