import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { RecentEntry } from "@/lib/dashboard";
import { card, num, txIco, txRow } from "@/lib/ui";

const HEADERS = ["Descrição", "Categoria", "Conta", "Data", "Valor"];

const txGrid = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 md:grid-cols-[1.7fr_1fr_1fr_0.7fr_0.9fr]";

interface ExtratoCardProps {
  recent: RecentEntry[];
}

export function ExtratoCard({ recent }: ExtratoCardProps) {
  return (
    <section className={`${card} col-span-12`}>
      <CardLabel action="Ver extrato completo" href="/extrato">
        Extrato recente
      </CardLabel>
      {recent.length === 0 ? (
        <div className="py-10 text-center text-[13px] text-faint">
          Nenhum lançamento ainda — registre o primeiro no Extrato
        </div>
      ) : (
        <>
          <div className={`${txGrid} border-b border-border px-2 pb-2.5 max-md:hidden`}>
            {HEADERS.map((header, i) => (
              <span
                key={header}
                className={`text-[12.5px] font-semibold text-faint ${i === 4 ? "text-right" : "text-left"}`}
              >
                {header}
              </span>
            ))}
          </div>
          <div className="mt-0.5 flex flex-col">
            {recent.map((tx) => (
              <div className={`${txGrid} ${txRow}`} key={tx.id}>
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={txIco}
                    style={{
                      color:
                        tx.kind === "ENTRADA"
                          ? "var(--pos)"
                          : tx.kind === "MOVIMENTACAO"
                            ? "var(--accent)"
                            : "var(--muted)",
                    }}
                  >
                    <Icon
                      name={tx.kind === "ENTRADA" ? "arrow" : tx.kind === "MOVIMENTACAO" ? "trend" : "card"}
                      size={15}
                    />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-text">{tx.description}</span>
                    <span className="block truncate text-xs text-faint md:hidden">
                      {tx.categoryName ?? "Sem categoria"}, {tx.dayLabel}
                    </span>
                  </span>
                </div>
                <span className="hidden items-center gap-2 md:inline-flex">
                  <span className="size-2 rounded-[3px]" style={{ background: "var(--faint)" }} />
                  <span className="text-[13px] text-muted">{tx.categoryName ?? "Sem categoria"}</span>
                </span>
                <span className="hidden truncate text-[13px] text-muted md:block">{tx.accountName}</span>
                <span className={`${num} hidden text-[13px] text-faint md:block`}>{tx.dayLabel}</span>
                <span className="text-right">
                  <Money
                    value={tx.amount}
                    size={14}
                    weight={650}
                    color={tx.amount > 0 ? "var(--pos)" : "var(--text)"}
                  />
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
