"use client";

import { motion } from "motion/react";
import { CardLabel } from "@/components/ui/CardLabel";
import { Delta } from "@/components/ui/Delta";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { MonthSummary } from "@/lib/dashboard";
import { card } from "@/lib/ui";

interface ResumoMesCardProps {
  month: MonthSummary;
}

const ease = [0.22, 1, 0.36, 1] as const;

export function ResumoMesCard({ month }: ResumoMesCardProps) {
  const savedPct = month.income > 0 ? Math.round((month.free / month.income) * 100) : null;
  const base = Math.max(month.income, month.expense, 1);
  const spentW = (Math.min(month.expense, base) / base) * 100;
  const freeW = month.free > 0 ? (month.free / base) * 100 : 0;
  const over = month.expense > month.income;

  const rows: [string, number, number | null, string, boolean][] = [
    ["Receitas", month.income, month.incomeDeltaPct, "var(--pos)", false],
    ["Despesas", month.expense, month.expenseDeltaPct, "var(--ink)", true],
    ["Saldo livre", month.free, null, "var(--accent)", false],
  ];

  return (
    <section className={`${card} h-full`}>
      <CardLabel action="Extrato" href="/extrato" icon={<Icon name="calendar" size={15} />}>
        Resumo do mês
      </CardLabel>
      <div className="flex items-baseline gap-2">
        <span
          className={`font-display text-[46px] leading-none font-normal tracking-[-0.04em] ${over ? "text-neg" : "text-text"}`}
        >
          {savedPct == null ? "—" : `${Math.abs(savedPct)}%`}
        </span>
      </div>
      <p className="mt-1.5 text-[13px] text-muted">
        {savedPct == null
          ? "Registre receitas para ver quanto sobra"
          : over
            ? "de gastos acima da renda este mês"
            : "da renda ficou com você este mês"}
      </p>
      <div className="mt-4 flex h-10 gap-1 overflow-hidden rounded-[14px] bg-hatch p-1">
        <motion.div
          className={`rounded-[10px] ${over ? "bg-neg" : "bg-ink"}`}
          initial={{ width: 0 }}
          animate={{ width: `${spentW}%` }}
          transition={{ duration: 0.9, ease, delay: 0.2 }}
        />
        {freeW > 0 && (
          <motion.div
            className="rounded-[10px] bg-accent"
            initial={{ width: 0 }}
            animate={{ width: `calc(${freeW}% - 4px)` }}
            transition={{ duration: 0.9, ease, delay: 0.45 }}
          />
        )}
      </div>
      <div className="mt-5 flex flex-1 flex-col justify-end gap-1">
        {rows.map(([label, value, delta, color, invert]) => (
          <div
            key={label}
            className="flex items-center justify-between gap-3 rounded-[14px] bg-surface-2 px-3.5 py-2.75"
          >
            <span className="inline-flex items-center gap-2.5 text-[13.5px] font-medium text-muted">
              <span className="size-2.5 rounded-full" style={{ background: color }} />
              {label}
            </span>
            <span className="inline-flex items-center gap-2">
              {delta != null && <Delta pct={delta} soft={false} invertColor={invert} />}
              <Money value={value} size={15} weight={650} />
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
