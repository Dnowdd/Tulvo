"use client";

import { useState } from "react";
import Link from "next/link";
import { AccountModal } from "@/components/contas/AccountModal";
import { Sparkline } from "@/components/charts/Sparkline";
import { AddBtn } from "@/components/ui/AddBtn";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { ACCOUNT_TYPE_LABELS, bankInitials, type BankAccountDTO } from "@/lib/account-types";
import type { BankAccountWithSpark } from "@/lib/bank-accounts";
import { hueColor, hueSoft } from "@/lib/colors";
import { card, emptyIc, iconBtn, link, num, page, statGrid } from "@/lib/ui";

interface ContasViewProps {
  accounts: BankAccountWithSpark[];
  delta30d: number;
}

type ModalState = { open: false } | { open: true; account: BankAccountDTO | null };

export function ContasView({ accounts, delta30d }: ContasViewProps) {
  const [modal, setModal] = useState<ModalState>({ open: false });
  const total = accounts.reduce((s, a) => s + a.balance, 0);
  const reserva = accounts.filter((a) => a.type === "POUPANCA").reduce((s, a) => s + a.balance, 0);
  const sub =
    accounts.length === 0
      ? "Nenhuma conta ainda — adicione a primeira"
      : `${accounts.length} ${accounts.length === 1 ? "conta conectada" : "contas conectadas"}`;

  return (
    <>
      <div className={page}>
        <PageHeader title="Contas" sub={sub}>
          <AddBtn onClick={() => setModal({ open: true, account: null })}>Adicionar conta</AddBtn>
        </PageHeader>

        <div className={statGrid}>
          <Stat label="Saldo total" span={4}>
            <Money value={total} size={27} weight={700} display dimOpacity={0.45} />
          </Stat>
          <Stat label="Em reserva / poupança" span={4} foot="Soma das contas poupança">
            <Money value={reserva} size={27} weight={700} display dimOpacity={0.45} />
          </Stat>
          <Stat label="Variação 30 dias" span={4} foot="Entradas − saídas no período">
            <Money
              value={delta30d}
              size={27}
              weight={700}
              display
              dimOpacity={0.45}
              color={delta30d > 0 ? "var(--pos)" : delta30d < 0 ? "var(--neg)" : "var(--text)"}
            />
          </Stat>
        </div>

        <div className={statGrid}>
          {accounts.map((account) => (
            <section className={`${card} col-span-6`} key={account.id}>
              <div className="flex items-center gap-3.25">
                <div
                  className="flex size-10.5 shrink-0 items-center justify-center rounded-xl text-sm font-bold"
                  style={{ background: hueSoft(account.hue), color: hueColor(account.hue) }}
                >
                  {bankInitials(account.bank)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[15.5px] font-bold text-text">{account.name}</div>
                  <div className="text-[12.5px] text-muted">
                    {account.bank} · {ACCOUNT_TYPE_LABELS[account.type]}
                  </div>
                </div>
                <button
                  className={`${iconBtn} size-8.5`}
                  onClick={() => setModal({ open: true, account })}
                  title="Editar conta"
                >
                  <Icon name="gear" size={15} />
                </button>
              </div>

              <div className="mt-5 mb-1.5 flex items-end justify-between gap-3">
                <div>
                  <div className="mb-1 text-[11.5px] font-semibold tracking-[0.03em] text-faint uppercase">
                    Saldo disponível
                  </div>
                  <Money value={account.balance} size={26} weight={700} display dimOpacity={0.45} />
                </div>
                <Sparkline
                  data={account.spark}
                  width={110}
                  height={38}
                  fill
                  color={account.spark[account.spark.length - 1] >= account.spark[0] ? "var(--pos)" : "var(--neg)"}
                />
              </div>

              <div className="mt-3.5 flex items-center justify-between border-t border-border pt-3.5">
                <span className={`${num} text-[13px] tracking-[0.08em] text-faint`}>
                  {account.last4 ? `•••• ${account.last4}` : "sem número"}
                </span>
                <span className="flex gap-2">
                  <Link className={link} href={{ pathname: "/extrato", query: { conta: account.id } }}>
                    Extrato
                  </Link>
                  <button className={link} onClick={() => setModal({ open: true, account })}>
                    Editar
                  </button>
                </span>
              </div>
            </section>
          ))}

          <button
            className="col-span-6 flex min-h-37.5 cursor-pointer flex-col items-center justify-center gap-3 rounded-card border-[1.5px] border-dashed border-border-strong bg-transparent p-(--pad) text-muted"
            onClick={() => setModal({ open: true, account: null })}
          >
            <div className={emptyIc}>
              <Icon name="plus" size={22} sw={2} />
            </div>
            <span className="text-[14.5px] font-semibold text-text">
              {accounts.length === 0 ? "Adicionar sua primeira conta" : "Adicionar outra conta"}
            </span>
            <span className="text-[12.5px] text-faint">Corrente, digital, poupança ou conjunta</span>
          </button>
        </div>
      </div>
      {modal.open && <AccountModal account={modal.account} onClose={() => setModal({ open: false })} />}
    </>
  );
}
