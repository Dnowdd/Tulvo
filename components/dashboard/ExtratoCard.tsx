import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { categoryDot } from "@/lib/colors";
import { recentTransactions } from "@/lib/finance-data";
import { card, num, txIco, txRow } from "@/lib/ui";

const HEADERS = ["Descrição", "Categoria", "Conta", "Data", "Valor"];

const txGrid = "grid grid-cols-[1.7fr_1fr_1fr_0.7fr_0.9fr] items-center gap-4";

export function ExtratoCard() {
  return (
    <section className={`${card} col-span-12`}>
      <CardLabel action="Ver extrato completo" href="/extrato">Extrato recente</CardLabel>
      <div className={`${txGrid} border-b border-border px-2 pb-2.5`}>
        {HEADERS.map((header, i) => (
          <span
            key={header}
            className={`text-[11.5px] font-semibold tracking-[0.04em] text-faint uppercase ${i === 4 ? "text-right" : "text-left"}`}
          >
            {header}
          </span>
        ))}
      </div>
      <div className="mt-0.5 flex flex-col">
        {recentTransactions.map((tx, idx) => (
          <div className={`${txGrid} ${txRow}`} key={idx}>
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={txIco}
                style={{ color: tx.kind === "in" ? "var(--pos)" : tx.kind === "move" ? "var(--accent)" : "var(--muted)" }}
              >
                <Icon name={tx.kind === "in" ? "arrow" : tx.kind === "move" ? "trend" : "card"} size={15} />
              </span>
              <span className="truncate text-sm font-semibold text-text">{tx.desc}</span>
            </div>
            <span className="inline-flex items-center gap-2">
              <span className="size-2 rounded-[3px]" style={{ background: categoryDot[tx.cat] || "var(--faint)" }} />
              <span className="text-[13px] text-muted">{tx.cat}</span>
            </span>
            <span className="truncate text-[13px] text-muted">{tx.acct}</span>
            <span className={`${num} text-[13px] text-faint`}>{tx.date}</span>
            <span className="text-right">
              <Money value={tx.amount} size={14} weight={650} color={tx.kind === "in" ? "var(--pos)" : "var(--text)"} />
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
