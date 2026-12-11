"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CardExpenseModal } from "@/components/cartoes/CardExpenseModal";
import { MerchantLogo } from "@/components/merchants/MerchantLogo";
import { CardModal } from "@/components/cartoes/CardModal";
import { InvoiceHistoryModal } from "@/components/cartoes/InvoiceHistoryModal";
import { PayInvoiceModal } from "@/components/cartoes/PayInvoiceModal";
import { AddBtn } from "@/components/ui/AddBtn";
import { Bar } from "@/components/ui/Bar";
import { Icon } from "@/components/ui/Icon";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { deleteCardExpense } from "@/lib/actions/cards";
import type { CreditCardDTO } from "@/lib/cards";
import { fmt0 } from "@/lib/format";
import type { AccountOption, CategoryOption } from "@/lib/transactions";
import { btn, btnAccent, card as cardCls, emptyIc, iconBtn, label, num, page, statGrid } from "@/lib/ui";

interface CartoesViewProps {
  cards: CreditCardDTO[];
  accounts: AccountOption[];
  categories: CategoryOption[];
  userName: string;
}

type ModalState =
  | { type: "card"; card: CreditCardDTO | null }
  | { type: "expense"; card: CreditCardDTO }
  | { type: "pay"; card: CreditCardDTO }
  | { type: "invoices"; card: CreditCardDTO }
  | null;

function nextDueLabel(cards: CreditCardDTO[]) {
  if (cards.length === 0) return null;
  const today = new Date().getDate();
  const days = cards.map((c) => ({
    day: c.dueDay,
    distance: c.dueDay >= today ? c.dueDay - today : c.dueDay + 31 - today,
  }));
  days.sort((a, b) => a.distance - b.distance);
  return days[0].day;
}

export function CartoesView({ cards, accounts, categories, userName }: CartoesViewProps) {
  const router = useRouter();
  const [modal, setModal] = useState<ModalState>(null);
  const [expenseToDelete, setExpenseToDelete] = useState<{ id: string; description: string } | null>(null);

  const totalOpen = cards.reduce((s, c) => s + c.openAmount, 0);
  const totalLimit = cards.reduce((s, c) => s + c.creditLimit, 0);
  const available = totalLimit - totalOpen;
  const nextDue = nextDueLabel(cards);
  const sub =
    cards.length === 0
      ? "Nenhum cartão ainda — adicione o primeiro"
      : `${cards.length} ${cards.length === 1 ? "cartão" : "cartões"}${nextDue ? ` · próximo vencimento dia ${nextDue}` : ""}`;

  return (
    <>
      <div className={page}>
        <PageHeader title="Cartões de crédito" sub={sub}>
          <AddBtn onClick={() => setModal({ type: "card", card: null })}>Adicionar cartão</AddBtn>
        </PageHeader>

        {cards.length > 0 && (
          <div className={statGrid}>
            <Stat label="Fatura atual" span={4} foot="Soma das faturas abertas">
              <Money value={totalOpen} size={30} weight={450} display dimOpacity={0.45} />
            </Stat>
            <Stat label="Limite disponível" span={4} foot={`de ${fmt0(totalLimit)} no total`}>
              <Money value={available} size={30} weight={450} display dimOpacity={0.45} color="var(--pos)" />
            </Stat>
            <Stat label="Uso do limite" span={4} foot="Recomendado abaixo de 30%">
              <span className={`${num} font-display text-[30px] font-[450] tracking-[-0.03em] text-text`}>
                {totalLimit > 0 ? Math.round((totalOpen / totalLimit) * 100) : 0}%
              </span>
            </Stat>
          </div>
        )}

        {cards.map((card) => {
          const pct = card.creditLimit > 0 ? (card.openAmount / card.creditLimit) * 100 : 0;
          return (
            <section className={`${cardCls} col-span-12`} key={card.id}>
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-[300px_1fr] lg:gap-7">
                <div
                  className="relative flex min-h-43 flex-col justify-between overflow-hidden rounded-2xl p-5 text-white shadow-card"
                  style={{
                    background: `linear-gradient(135deg, oklch(0.48 0.14 ${card.hue}), oklch(0.32 0.1 ${card.hue + 18}))`,
                  }}
                >
                  <span
                    className="absolute -top-10 -right-7.5 size-32.5 rounded-full opacity-55 blur-[30px]"
                    style={{ background: `oklch(0.7 0.16 ${card.hue})` }}
                  />
                  <div className="relative flex items-start justify-between">
                    <span className="h-7 w-9.5 rounded-md bg-[linear-gradient(135deg,rgba(255,255,255,.85),rgba(255,255,255,.5))]" />
                    <span className="text-sm font-bold tracking-[0.02em] opacity-95">{card.brand}</span>
                  </div>
                  <div className="relative">
                    <div className={`${num} text-[17px] font-medium tracking-[0.18em] opacity-92`}>
                      •••• •••• •••• {card.last4 ?? "••••"}
                    </div>
                    <div className="mt-3.5 flex items-end justify-between">
                      <div>
                        <div className="text-[9.5px] tracking-[0.1em] uppercase opacity-70">Titular</div>
                        <div className="text-[13px] font-semibold tracking-[0.03em]">{userName.toUpperCase()}</div>
                      </div>
                      <div className="text-[13.5px] font-bold tracking-[0.05em]">{card.name}</div>
                    </div>
                  </div>
                </div>

                <div className="flex min-w-0 flex-col">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex gap-7.5">
                      <div>
                        <div className={label}>Fatura atual</div>
                        <div className="mt-1.75">
                          <Money value={card.openAmount} size={24} weight={700} display dimOpacity={0.45} />
                        </div>
                      </div>
                      <div>
                        <div className={label}>Vencimento</div>
                        <div className="mt-2.25 text-base font-bold text-text">dia {card.dueDay}</div>
                        <div className="mt-0.5 text-xs text-faint">fecha dia {card.closingDay}</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.25">
                      <button
                        className={`${iconBtn} size-8.5`}
                        onClick={() => setModal({ type: "card", card })}
                        title="Editar cartão"
                      >
                        <Icon name="gear" size={15} />
                      </button>
                      <button className={btn} onClick={() => setModal({ type: "invoices", card })}>
                        <Icon name="list" size={15} />
                        Faturas
                      </button>
                      <button className={btn} onClick={() => setModal({ type: "expense", card })}>
                        <Icon name="plus" size={15} sw={2} />
                        Lançar gasto
                      </button>
                      <button
                        className={btnAccent}
                        onClick={() => setModal({ type: "pay", card })}
                        disabled={card.openAmount <= 0}
                      >
                        Pagar fatura
                      </button>
                    </div>
                  </div>

                  <div className="mt-4.5 mb-1.5">
                    <div className="mb-2 flex justify-between">
                      <span className="text-[12.5px] text-muted">Limite utilizado · {Math.round(pct)}%</span>
                      <span className={`${num} text-[12.5px] text-faint`}>
                        {fmt0(card.openAmount)} de {fmt0(card.creditLimit)}
                      </span>
                    </div>
                    <Bar pct={pct} color={pct > 70 ? "var(--neg)" : "var(--accent)"} height={8} />
                  </div>

                  <div className="mt-3.5 border-t border-border pt-3">
                    <div className={`${label} mb-2`}>Fatura aberta</div>
                    {card.recentExpenses.length === 0 && (
                      <div className="py-2 text-[13px] text-faint">Nenhum gasto em aberto — fatura zerada.</div>
                    )}
                    {card.recentExpenses.map((expense) => (
                      <div key={expense.id} className="group flex items-center gap-3 py-1.75">
                        {expense.merchant ? (
                          <MerchantLogo merchant={expense.merchant} size={30} />
                        ) : (
                          <span className="flex size-7.5 flex-none items-center justify-center rounded-full bg-surface-2 text-muted">
                            <Icon name="card" size={14} />
                          </span>
                        )}
                        <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-text">
                          {expense.description}
                        </span>
                        <span className="hidden text-[12.5px] text-muted sm:inline">
                          {expense.categoryName ?? "Sem categoria"}
                        </span>
                        <span className={`${num} hidden w-13 text-right text-[12.5px] text-faint sm:inline`}>
                          {expense.dayLabel}
                        </span>
                        <span className="w-24 text-right">
                          <Money value={-expense.amount} size={13.5} weight={650} />
                        </span>
                        <button
                          className={`${iconBtn} size-7 opacity-0 transition-opacity group-hover:opacity-100 hover:text-neg focus-visible:opacity-100 [@media(hover:none)]:opacity-100`}
                          onClick={() => setExpenseToDelete({ id: expense.id, description: expense.description })}
                          title="Excluir gasto"
                        >
                          <svg
                            width="13"
                            height="13"
                            viewBox="0 0 20 20"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.7"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M3.5 5.5h13M8 5V3.5h4V5M5.5 5.5l.8 11a1.5 1.5 0 001.5 1.4h4.4a1.5 1.5 0 001.5-1.4l.8-11M8.2 9v5M11.8 9v5" />
                          </svg>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          );
        })}

        <button
          className="flex min-h-37.5 cursor-pointer flex-col items-center justify-center gap-3 rounded-card border-[1.5px] border-dashed border-border-strong bg-transparent p-(--pad) text-muted"
          onClick={() => setModal({ type: "card", card: null })}
        >
          <div className={emptyIc}>
            <Icon name="plus" size={22} sw={2} />
          </div>
          <span className="text-[14.5px] font-semibold text-text">
            {cards.length === 0 ? "Adicionar seu primeiro cartão" : "Adicionar outro cartão"}
          </span>
          <span className="text-[12.5px] text-faint">Limite, fechamento e vencimento ficam por sua conta</span>
        </button>
      </div>
      {expenseToDelete && (
        <ConfirmDialog
          title="Excluir gasto?"
          description={<>O gasto “{expenseToDelete.description}” será excluído da fatura.</>}
          onClose={() => setExpenseToDelete(null)}
          onConfirm={async () => {
            await deleteCardExpense(expenseToDelete.id);
            router.refresh();
          }}
        />
      )}
      {modal?.type === "card" && <CardModal card={modal.card} onClose={() => setModal(null)} />}
      {modal?.type === "expense" && (
        <CardExpenseModal
          cardId={modal.card.id}
          cardName={modal.card.name}
          categories={categories}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === "pay" && (
        <PayInvoiceModal card={modal.card} accounts={accounts} onClose={() => setModal(null)} />
      )}
      {modal?.type === "invoices" && (
        <InvoiceHistoryModal cardId={modal.card.id} cardName={modal.card.name} onClose={() => setModal(null)} />
      )}
    </>
  );
}
