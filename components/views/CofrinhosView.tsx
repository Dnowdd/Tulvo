"use client";

import { useState } from "react";
import { CofrinhoActionsModal } from "@/components/cofrinhos/CofrinhoActionsModal";
import { CofrinhoLedgerModal } from "@/components/cofrinhos/CofrinhoLedgerModal";
import { CofrinhoModal } from "@/components/cofrinhos/CofrinhoModal";
import { AddBtn } from "@/components/ui/AddBtn";
import { Bar } from "@/components/ui/Bar";
import { BoxIcon } from "@/components/ui/BoxIcon";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { hueColor, hueSoft } from "@/lib/colors";
import type { CofrinhoDTO, CofrinhosData } from "@/lib/cofrinho-types";
import { fmt0 } from "@/lib/format";
import type { AccountOption } from "@/lib/transactions";
import { btn, btnAccent, card, emptyIc, num, page, statGrid, tag } from "@/lib/ui";

type ModalState =
  | { type: "new" }
  | { type: "edit"; cofrinho: CofrinhoDTO }
  | { type: "action"; cofrinho: CofrinhoDTO; action: "guardar" | "resgatar" }
  | { type: "ledger"; cofrinho: CofrinhoDTO }
  | null;

interface CofrinhosViewProps {
  data: CofrinhosData;
  accounts: AccountOption[];
}

export function CofrinhosView({ data, accounts }: CofrinhosViewProps) {
  const [modal, setModal] = useState<ModalState>(null);
  const { cofrinhos, total, monthlyYield } = data;
  const noAccounts = accounts.length === 0;

  return (
    <>
    <div className={page}>
      <PageHeader title="Cofrinhos" sub="Reservas separadas, rendendo automaticamente">
        <AddBtn onClick={() => setModal({ type: "new" })}>Novo cofrinho</AddBtn>
      </PageHeader>

      {cofrinhos.length === 0 ? (
        <section className={`${card} col-span-12`}>
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <div className={emptyIc}>
              <BoxIcon name="coin" size={26} />
            </div>
            <span className="text-base font-semibold text-text">Nenhum cofrinho ainda</span>
            <span className="max-w-80 text-[13px] leading-relaxed text-muted">
              Crie cofrinhos para separar dinheiro por objetivo e acompanhar o rendimento estimado.
            </span>
            <button
              className="mt-1 flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:brightness-[1.07] active:scale-[0.97]"
              onClick={() => setModal({ type: "new" })}
            >
              <Icon name="plus" size={16} sw={2.1} />
              Criar cofrinho
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className={statGrid}>
            <Stat label="Total reservado" span={4}>
              <Money value={total} size={25} weight={700} display dimOpacity={0.45} />
            </Stat>
            <Stat label="Rendimento estimado" span={4} foot="Projeção para este mês">
              <Money value={monthlyYield} size={25} weight={700} display dimOpacity={0.45} color="var(--pos)" />
            </Stat>
            <Stat label="Cofrinhos ativos" span={4} foot="Todos rendendo 100% do CDI">
              <span className={`${num} text-[25px] font-bold text-text`}>{cofrinhos.length}</span>
            </Stat>
          </div>

          <div className={statGrid}>
            {cofrinhos.map((cofrinho) => (
              <section className={`${card} col-span-6`} key={cofrinho.id}>
                <div className="flex items-center gap-3.25">
                  <div
                    className="flex size-11 shrink-0 items-center justify-center rounded-[13px]"
                    style={{ background: hueSoft(cofrinho.hue), color: hueColor(cofrinho.hue) }}
                  >
                    <BoxIcon name={cofrinho.icon} size={21} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15.5px] font-bold text-text">{cofrinho.name}</div>
                    <div className="truncate text-[12.5px] text-muted">{cofrinho.rule ?? (cofrinho.linkedGoal ? `Meta: ${cofrinho.linkedGoal}` : "Guarda quando você quiser")}</div>
                  </div>
                  <span className={`${tag} bg-pos-soft text-pos`}>100% CDI</span>
                  <button className="flex size-7 cursor-pointer items-center justify-center rounded-full text-faint transition hover:bg-surface-hover hover:text-text" onClick={() => setModal({ type: "ledger", cofrinho })} title="Ver extrato">
                    <Icon name="bars" size={14} />
                  </button>
                  <button className="flex size-7 cursor-pointer items-center justify-center rounded-full text-faint transition hover:bg-surface-hover hover:text-text" onClick={() => setModal({ type: "edit", cofrinho })} title="Editar cofrinho">
                    <Icon name="gear" size={14} />
                  </button>
                </div>

                <div className="mt-4.5 mb-2.5 flex items-baseline gap-2">
                  <Money value={cofrinho.balance} size={24} weight={700} display dimOpacity={0.45} />
                  {cofrinho.target != null && <span className={`${num} text-[13px] text-faint`}>de {fmt0(cofrinho.target)}</span>}
                </div>
                {cofrinho.pct != null ? (
                  <Bar pct={cofrinho.pct} color={hueColor(cofrinho.hue)} height={7} />
                ) : (
                  <div className="text-[12.5px] text-faint">Sem meta definida · guarda automaticamente</div>
                )}

                <div className="mt-4 flex gap-2.25">
                  <button className={`${btnAccent} flex-1 justify-center`} onClick={() => setModal({ type: "action", cofrinho, action: "guardar" })} disabled={noAccounts}>
                    <Icon name="plus" size={15} sw={2.1} />
                    Guardar
                  </button>
                  <button className={`${btn} flex-1 justify-center`} onClick={() => setModal({ type: "action", cofrinho, action: "resgatar" })} disabled={noAccounts || cofrinho.balance <= 0}>
                    <Icon name="arrow" size={15} />
                    Resgatar
                  </button>
                </div>
              </section>
            ))}
          </div>

          {noAccounts && (
            <p className="col-span-12 -mt-2 text-[12.5px] text-faint">Adicione uma conta para guardar e resgatar dos cofrinhos.</p>
          )}
        </>
      )}

    </div>
      {modal?.type === "new" && <CofrinhoModal cofrinho={null} onClose={() => setModal(null)} />}
      {modal?.type === "edit" && <CofrinhoModal cofrinho={modal.cofrinho} onClose={() => setModal(null)} />}
      {modal?.type === "action" && <CofrinhoActionsModal cofrinho={modal.cofrinho} accounts={accounts} initialAction={modal.action} onClose={() => setModal(null)} />}
      {modal?.type === "ledger" && <CofrinhoLedgerModal cofrinhoId={modal.cofrinho.id} cofrinhoName={modal.cofrinho.name} onClose={() => setModal(null)} />}
    </>
  );
}
