"use client";

import { useState } from "react";
import { CofrinhoActionsModal } from "@/components/cofrinhos/CofrinhoActionsModal";
import { CofrinhoBalanceModal } from "@/components/cofrinhos/CofrinhoBalanceModal";
import { CofrinhoLedgerModal } from "@/components/cofrinhos/CofrinhoLedgerModal";
import { CofrinhoModal } from "@/components/cofrinhos/CofrinhoModal";
import { AddBtn } from "@/components/ui/AddBtn";
import { Bar } from "@/components/ui/Bar";
import { BoxIcon } from "@/components/ui/BoxIcon";
import { HelpTip } from "@/components/ui/HelpTip";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { hueColor, hueSoft } from "@/lib/colors";
import type { CofrinhoDTO, CofrinhosData } from "@/lib/cofrinho-types";
import { fmt0 } from "@/lib/format";
import type { AccountOption } from "@/lib/transactions";
import { card, emptyIc, page, statGrid } from "@/lib/ui";

type ModalState =
  | { type: "new" }
  | { type: "edit"; cofrinho: CofrinhoDTO }
  | { type: "action"; cofrinho: CofrinhoDTO; action: "guardar" | "resgatar" }
  | { type: "balance"; cofrinho: CofrinhoDTO; action: "yield" | "adjust" }
  | { type: "ledger"; cofrinho: CofrinhoDTO }
  | null;

interface CofrinhosViewProps {
  data: CofrinhosData;
  accounts: AccountOption[];
}

const secondaryAction =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted transition hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-accent";

export function CofrinhosView({ data, accounts }: CofrinhosViewProps) {
  const [modal, setModal] = useState<ModalState>(null);
  const { cofrinhos, total, grossTotal, recordedYield } = data;

  return (
    <>
      <div className={page}>
        <PageHeader title="Cofrinhos" sub="Seu dinheiro separado por objetivo.">
          <AddBtn onClick={() => setModal({ type: "new" })}>Novo cofrinho</AddBtn>
        </PageHeader>

        {cofrinhos.length === 0 ? (
          <section className={card}>
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <div className={emptyIc}>
                <BoxIcon name="coin" size={25} />
              </div>
              <h2 className="text-base font-semibold text-text">Comece sua próxima reserva</h2>
              <p className="max-w-80 text-[13px] leading-relaxed text-muted">
                Separe dinheiro, acompanhe sua meta e registre os rendimentos de cada cofrinho.
              </p>
              <AddBtn onClick={() => setModal({ type: "new" })}>Criar cofrinho</AddBtn>
            </div>
          </section>
        ) : (
          <>
            <div className={statGrid}>
              <Stat
                label="Total reservado"
                span={4}
                foot={grossTotal > total ? undefined : "Somando todos os cofrinhos"}
              >
                <Money value={grossTotal} size={30} weight={450} display />
                {grossTotal > total && (
                  <span className="flex items-center gap-1 text-[12px] text-faint">
                    líquido <Money value={total} size={12} weight={600} color="var(--muted)" />
                  </span>
                )}
              </Stat>
              <Stat label="Rendimentos registrados" span={4} foot="Desde a criação de cada cofrinho">
                <Money value={recordedYield} size={30} weight={450} display color="var(--pos)" />
              </Stat>
              <Stat label="Cofrinhos ativos" span={4} foot="Reservas com saldo ou meta">
                <span className="font-display text-[30px] font-[450] tracking-[-0.03em] text-text tabular-nums">
                  {cofrinhos.length}
                </span>
              </Stat>
            </div>

            <div className="grid grid-cols-1 gap-(--gap) md:grid-cols-2 xl:grid-cols-3">
              {cofrinhos.map((cofrinho) => (
                <section className={`${card} transition-transform hover:-translate-y-0.5`} key={cofrinho.id}>
                  <div className="flex items-center gap-2.5">
                    <div
                      className="flex size-10 shrink-0 items-center justify-center rounded-full"
                      style={{
                        background: hueSoft(cofrinho.hue),
                        color: hueColor(cofrinho.hue),
                      }}
                    >
                      <BoxIcon name={cofrinho.icon} size={18} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-sm font-semibold text-text" title={cofrinho.name}>
                        {cofrinho.name}
                      </h2>
                      <p
                        className="truncate text-xs text-faint"
                        title={cofrinho.rule ?? cofrinho.linkedGoal ?? undefined}
                      >
                        {cofrinho.rule ?? (cofrinho.linkedGoal ? `Meta: ${cofrinho.linkedGoal}` : "Reserva pessoal")}
                      </p>
                    </div>
                    <button
                      type="button"
                      className={`${secondaryAction} size-8 px-0`}
                      onClick={() => setModal({ type: "edit", cofrinho })}
                      aria-label={`Editar ${cofrinho.name}`}
                      title="Editar cofrinho"
                    >
                      <Icon name="edit" size={15} />
                    </button>
                  </div>

                  <div className="mt-4 flex items-end justify-between gap-2">
                    <div className="flex flex-col">
                      <span className="flex items-center gap-1 text-[11px] text-faint">
                        Saldo líquido
                        <HelpTip label="O que são saldo líquido e bruto?">
                          O líquido é quanto você recebe se resgatar hoje. O bruto é o valor antes de IR, IOF e taxas;
                          atualize em “Ajustar saldo”.
                        </HelpTip>
                      </span>
                      <Money value={cofrinho.balance} size={28} weight={450} display />
                    </div>
                    <div className="flex flex-col items-end gap-0.5 pb-0.5 text-[11px]">
                      {cofrinho.grossBalance > cofrinho.balance && (
                        <span className="flex flex-col items-end text-faint">
                          <span>Bruto</span>
                          <Money value={cofrinho.grossBalance} size={11} weight={600} color="var(--muted)" />
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mt-3">
                    {cofrinho.target != null && cofrinho.pct != null ? (
                      <>
                        <div className="mb-1.5 flex justify-between gap-2 text-[11px] text-muted">
                          <span>{Math.round(cofrinho.pct)}% da meta</span>
                          <span>{fmt0(cofrinho.target)}</span>
                        </div>
                        <Bar pct={Math.max(0, Math.min(100, cofrinho.pct))} color={hueColor(cofrinho.hue)} height={4} />
                      </>
                    ) : (
                      <p className="text-[11px] text-faint">Sem meta de valor</p>
                    )}
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-muted">Rendimento registrado</span>
                    <Money value={cofrinho.recordedYield} size={12} weight={600} color="var(--pos)" />
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border pt-3">
                    <button
                      type="button"
                      className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-accent text-xs font-semibold text-accent-text transition hover:brightness-110"
                      onClick={() =>
                        setModal({
                          type: "action",
                          cofrinho,
                          action: "guardar",
                        })
                      }
                    >
                      <Icon name="arrow-down" size={14} />
                      Guardar
                    </button>
                    <button
                      type="button"
                      className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border text-xs font-semibold text-text transition hover:bg-surface-hover"
                      onClick={() =>
                        setModal({
                          type: "action",
                          cofrinho,
                          action: "resgatar",
                        })
                      }
                    >
                      <Icon name="arrow" size={14} />
                      Resgatar
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-1">
                    <button
                      type="button"
                      className={secondaryAction}
                      onClick={() => setModal({ type: "ledger", cofrinho })}
                    >
                      <Icon name="list" size={14} />
                      Extrato
                      <span className="text-[10px] text-faint">{cofrinho.movementCount}</span>
                    </button>
                    <div className="flex gap-0.5">
                      <button
                        type="button"
                        className={secondaryAction}
                        onClick={() =>
                          setModal({
                            type: "balance",
                            cofrinho,
                            action: "yield",
                          })
                        }
                      >
                        <Icon name="trend" size={14} />
                        Rendimento
                      </button>
                      <button
                        type="button"
                        className={secondaryAction}
                        onClick={() =>
                          setModal({
                            type: "balance",
                            cofrinho,
                            action: "adjust",
                          })
                        }
                        title="Editar o valor atual do cofrinho"
                      >
                        <Icon name="edit" size={13} />
                        Ajustar saldo
                      </button>
                    </div>
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
      {modal?.type === "new" && <CofrinhoModal cofrinho={null} onClose={() => setModal(null)} />}
      {modal?.type === "edit" && <CofrinhoModal cofrinho={modal.cofrinho} onClose={() => setModal(null)} />}
      {modal?.type === "action" && (
        <CofrinhoActionsModal
          cofrinho={modal.cofrinho}
          accounts={accounts}
          initialAction={modal.action}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === "balance" && (
        <CofrinhoBalanceModal cofrinho={modal.cofrinho} initialAction={modal.action} onClose={() => setModal(null)} />
      )}
      {modal?.type === "ledger" && (
        <CofrinhoLedgerModal
          cofrinhoId={modal.cofrinho.id}
          cofrinhoName={modal.cofrinho.name}
          currentBalance={
            cofrinhos.find((cofrinho) => cofrinho.id === modal.cofrinho.id)?.balance ?? modal.cofrinho.balance
          }
          onClose={() => setModal(null)}
        />
      )}
    </>
  );
}
