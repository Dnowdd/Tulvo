"use client";

import { useState } from "react";
import { fmt0 } from "@/lib/format";
import type { MonthFlow } from "@/lib/report-types";

interface CashflowBarsProps {
  data: MonthFlow[];
}

const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });

export function CashflowBars({ data }: CashflowBarsProps) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => Math.max(d.income, d.expense)));
  const H = 180;
  const ticks = [1, 0.5, 0];

  return (
    <div className="relative mt-2 flex gap-2" onMouseLeave={() => setActive(null)}>
      <div
        className="flex w-9 flex-none flex-col justify-between text-right text-[11px] leading-none text-faint tabular-nums"
        style={{ height: H }}
      >
        {ticks.map((t) => (
          <span key={t}>{compact.format(max * t)}</span>
        ))}
      </div>
      <div className="relative min-w-0 flex-1">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 flex flex-col justify-between"
          style={{ height: H }}
        >
          {ticks.map((t) => (
            <span key={t} className="block h-px w-full bg-border" />
          ))}
        </div>
        <div className="relative flex items-end">
          {data.map((d, i) => {
            const net = d.income - d.expense;
            const on = active === i;
            return (
              <button
                key={d.m}
                type="button"
                aria-label={`${d.m}: receitas ${fmt0(d.income)}, despesas ${fmt0(d.expense)}, saldo ${fmt0(net)}`}
                className="relative flex min-w-0 flex-1 cursor-default flex-col items-center gap-2 rounded-field outline-none focus-visible:ring-2 focus-visible:ring-accent"
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              >
                <span
                  className={`absolute inset-x-0.5 top-0 rounded-field bg-surface-hover transition-opacity ${on ? "opacity-100" : "opacity-0"}`}
                  style={{ height: H }}
                />
                <span className="relative flex items-end gap-1" style={{ height: H }}>
                  <span
                    className="w-3 rounded-t-[4px] bg-pos transition-[height] duration-600 ease-[cubic-bezier(0.3,0.8,0.3,1)] sm:w-4"
                    style={{ height: `${(d.income / max) * 100}%` }}
                  />
                  <span
                    className="w-3 rounded-t-[4px] bg-neg opacity-85 transition-[height] duration-600 ease-[cubic-bezier(0.3,0.8,0.3,1)] sm:w-4"
                    style={{ height: `${(d.expense / max) * 100}%` }}
                  />
                </span>
                <span className="relative flex flex-col items-center leading-tight">
                  <span className="text-xs font-medium text-muted">{d.m}</span>
                  <span className={`text-[11px] font-semibold tabular-nums ${net >= 0 ? "text-pos" : "text-neg"}`}>
                    {net >= 0 ? "+" : "−"}
                    {compact.format(Math.abs(net))}
                  </span>
                </span>
                {on && (
                  <span
                    role="tooltip"
                    className={`absolute top-2 z-10 w-44 rounded-field border border-border bg-surface p-3 text-left shadow-popover motion-safe:animate-pop ${
                      i >= data.length / 2 ? "right-full mr-1" : "left-full ml-1"
                    }`}
                  >
                    <span className="mb-1.5 block text-[13px] font-bold text-text">{d.m}</span>
                    <span className="flex justify-between text-[12.5px] text-muted">
                      Receitas <b className="font-semibold text-pos tabular-nums">{fmt0(d.income)}</b>
                    </span>
                    <span className="flex justify-between text-[12.5px] text-muted">
                      Despesas <b className="font-semibold text-neg tabular-nums">{fmt0(d.expense)}</b>
                    </span>
                    <span className="mt-1.5 flex justify-between border-t border-border pt-1.5 text-[12.5px] text-muted">
                      Saldo{" "}
                      <b className={`font-semibold tabular-nums ${net >= 0 ? "text-text" : "text-neg"}`}>{fmt0(net)}</b>
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
