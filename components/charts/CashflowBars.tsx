import { fmt0 } from "@/lib/format";
import type { MonthlyFlow } from "@/lib/finance-data";

interface CashflowBarsProps {
  data: MonthlyFlow[];
}

export function CashflowBars({ data }: CashflowBarsProps) {
  const max = Math.max(...data.map((d) => Math.max(d.income, d.expense)));
  const H = 168;
  return (
    <div className="mt-2 flex items-end" style={{ height: H + 28 }}>
      {data.map((d) => (
        <div key={d.m} className="flex flex-1 flex-col items-center gap-2.25">
          <div className="flex items-end gap-1.25" style={{ height: H }}>
            <div
              title={`Receitas ${fmt0(d.income)}`}
              className="w-4 rounded-t-[5px] bg-pos transition-[height] duration-600 ease-[cubic-bezier(0.3,0.8,0.3,1)]"
              style={{ height: `${(d.income / max) * 100}%` }}
            />
            <div
              title={`Despesas ${fmt0(d.expense)}`}
              className="w-4 rounded-t-[5px] bg-neg opacity-85 transition-[height] duration-600 ease-[cubic-bezier(0.3,0.8,0.3,1)]"
              style={{ height: `${(d.expense / max) * 100}%` }}
            />
          </div>
          <span className="text-xs font-medium text-muted">{d.m}</span>
        </div>
      ))}
    </div>
  );
}
