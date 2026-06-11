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
import { btn, btnAccent, card, page, searchInput, statGrid, txIco, txRow } from "@/lib/ui";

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
    <div className={page}>
      <PageHeader title="Extrato" sub={`${rows.length} lançamentos · junho de 2026`}>
        <button className={btn}>
          <Icon name="bars" size={16} />
          Exportar
        </button>
        <button className={btnAccent}>
          <Icon name="plus" size={16} sw={2.1} />
          Lançar manual
        </button>
      </PageHeader>

      <div className={statGrid}>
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

      <section className={`${card} col-span-12 gap-0`}>
        <div className="mb-1.5 flex flex-wrap items-center gap-2.5 border-b border-border pb-4">
          <label className="flex h-10 w-70 flex-none cursor-text items-center gap-2.25 rounded-[22px] border border-accent bg-surface px-3.5 text-faint ring-4 ring-accent-soft">
            <Icon name="search" size={16} />
            <input className={searchInput} placeholder="Buscar lançamento…" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <Select value={cat} options={[ALL_CATEGORIES, ...allCategories]} onChange={setCat} icon="grid" />
          <Select value={acct} options={[ALL_ACCOUNTS, ...allAccounts]} onChange={setAcct} icon="wallet" />
          <div className="flex-1" />
          <Segmented value={type} options={typeOptions} onChange={setType} />
        </div>

        {groups.length === 0 && (
          <div className="py-12 text-center text-sm text-muted">
            Nenhum lançamento encontrado com esses filtros.
          </div>
        )}

        {groups.map((group) => {
          const dayTotal = group.items.reduce((s, t) => s + t.amount, 0);
          return (
            <div key={group.day}>
              <div className="flex items-baseline gap-2 px-2 pt-4 pb-2.25">
                <span className="text-[12.5px] font-bold tracking-[0.01em] text-text">{group.day}</span>
                <span className="text-xs font-medium text-faint">{group.wd}</span>
                <span className="ml-auto text-[12.5px] font-semibold text-muted">
                  <Money value={dayTotal} size={12.5} weight={600} color={dayTotal >= 0 ? "var(--pos)" : "var(--muted)"} />
                </span>
              </div>
              {group.items.map((t, i) => (
                <div className={`grid grid-cols-[minmax(0,2.4fr)_1.1fr_1fr_1fr] items-center gap-4 ${txRow}`} key={i}>
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={txIco}
                      style={{ color: t.kind === "in" ? "var(--pos)" : t.kind === "move" ? "var(--accent)" : "var(--muted)" }}
                    >
                      <Icon name={t.kind === "in" ? "arrow" : t.kind === "move" ? "trend" : "card"} size={15} />
                    </span>
                    <span className="truncate text-sm font-semibold text-text">{t.desc}</span>
                  </div>
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <span className="size-2 shrink-0 rounded-[3px]" style={{ background: categoryDot[t.cat] || "var(--faint)" }} />
                    <span className="truncate text-[13px] text-muted">{t.cat}</span>
                  </span>
                  <span className="truncate text-[13px] text-muted">{t.acct}</span>
                  <span className="text-right">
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
