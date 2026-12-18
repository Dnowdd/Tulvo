"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CardExpenseModal } from "@/components/cartoes/CardExpenseModal";
import { MerchantLogo } from "@/components/merchants/MerchantLogo";
import { CardModal } from "@/components/cartoes/CardModal";
import { InvoiceHistoryModal } from "@/components/cartoes/InvoiceHistoryModal";
import { PayInvoiceModal } from "@/components/cartoes/PayInvoiceModal";
import { PluggyCardDetails } from "@/components/pluggy/PluggyCardDetails";
import { PluggyManagementLinks } from "@/components/pluggy/PluggyConnectionLinks";
import { PluggyLinkDialog } from "@/components/pluggy/PluggyLinkDialog";
import { PluggyLinkRow, type LinkedSource } from "@/components/pluggy/PluggyLinkRow";
import { EntryTagsModal } from "@/components/tags/EntryTagsModal";
import { TagChipList } from "@/components/tags/TagChip";
import { AddBtn } from "@/components/ui/AddBtn";
import { Bar } from "@/components/ui/Bar";
import { Icon } from "@/components/ui/Icon";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { deleteCardExpense } from "@/lib/actions/cards";
import type { CardExpenseDTO, CreditCardDTO } from "@/lib/cards";
import type { TagRef } from "@/lib/tag-math";
import { fmt0 } from "@/lib/format";
import type { AccountOption, CategoryOption } from "@/lib/transactions";
import { btn, btnAccent, card as cardCls, emptyIc, iconBtn, label, num, page, statGrid } from "@/lib/ui";

interface CartoesViewProps {
  cards: CreditCardDTO[];
  accounts: AccountOption[];
  categories: CategoryOption[];
  tags: TagRef[];
  pluggy: { enabled: boolean; configured: boolean; links: LinkedSource[] };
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

export function CartoesView({ cards, accounts, categories, tags, pluggy }: CartoesViewProps) {
  const router = useRouter();
  const t = useTranslations("cards.view");
  const tp = useTranslations("pluggy.links");
  const tc = useTranslations("common");
  const tTags = useTranslations("tags");
  const [tagging, setTagging] = useState<CardExpenseDTO | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [expenseToDelete, setExpenseToDelete] = useState<{ id: string; description: string } | null>(null);

  const [connectTarget, setConnectTarget] = useState<{ id?: string } | null>(null);
  const paymentCard = modal?.type === "pay" ? cards.find((card) => card.id === modal.card.id) : undefined;
  const connected = new Map(pluggy.links.map((item) => [item.creditCardId, item]));
  const destinations = cards
    .filter((card) => !connected.has(card.id))
    .map(({ id, name, brand }) => ({ id, name, detail: brand }));
  const totalOpen = cards.reduce((s, c) => s + Math.max(0, c.openAmount), 0);
  const totalLimit = cards.reduce((s, c) => s + c.creditLimit, 0);
  const available = totalLimit - totalOpen;
  const nextDue = nextDueLabel(cards);
  const sub = cards.length === 0 || nextDue == null ? t("empty") : t("summary", { count: cards.length, day: nextDue });

  return (
    <>
      <div className={page}>
        <PageHeader title={t("title")} sub={sub}>
          {pluggy.enabled &&
            (pluggy.configured ? (
              destinations.length > 0 && (
                <button className={btn} onClick={() => setConnectTarget({})}>
                  <Icon name="plug" size={16} />
                  {tp("connectCard")}
                </button>
              )
            ) : (
              <Link className={btn} href="/conta#meu-pluggy">
                <Icon name="plug" size={16} />
                {tp("setup")}
              </Link>
            ))}
          <AddBtn onClick={() => setModal({ type: "card", card: null })}>{t("add")}</AddBtn>
        </PageHeader>
        {pluggy.enabled && <PluggyManagementLinks fromCards />}

        {cards.length > 0 && (
          <div className={statGrid}>
            <Stat label={t("stats.current")} span={4} foot={t("stats.currentFoot")}>
              <Money value={totalOpen} size={30} weight={450} display dimOpacity={0.45} />
            </Stat>
            <Stat label={t("stats.available")} span={4} foot={t("stats.availableFoot", { limit: fmt0(totalLimit) })}>
              <Money value={available} size={30} weight={450} display dimOpacity={0.45} color="var(--pos)" />
            </Stat>
            <Stat label={t("stats.usage")} span={4} foot={t("stats.usageFoot")}>
              <span className={`${num} font-display text-[30px] font-[450] tracking-[-0.03em] text-text`}>
                {totalLimit > 0 ? Math.round((totalOpen / totalLimit) * 100) : 0}%
              </span>
            </Stat>
          </div>
        )}

        {cards.map((card) => {
          const connection = connected.get(card.id);
          const used = Math.max(0, card.openAmount);
          const pct = card.creditLimit > 0 ? (used / card.creditLimit) * 100 : 0;
          return (
            <section className={`${cardCls} col-span-12 scroll-mt-24`} id={`cartao-${card.id}`} key={card.id}>
              <div className="grid gap-4">
                <div className="flex min-w-0 items-center gap-3 rounded-field border border-border bg-surface-2 px-3.5 py-3">
                  <span
                    aria-hidden="true"
                    className="flex size-10 shrink-0 items-center justify-center rounded-xl text-white"
                    style={{ backgroundColor: `oklch(0.42 0.13 ${card.hue})` }}
                  >
                    <Icon name="card" size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[15.5px] font-bold text-text">{card.name}</h2>
                    <span className="text-xs text-muted">
                      {card.brand}
                      {card.last4 && ` · •••• ${card.last4}`}
                    </span>
                  </div>
                  <button
                    className={`${iconBtn} size-8.5`}
                    onClick={() => setModal({ type: "card", card })}
                    aria-label={t("editTitle")}
                  >
                    <Icon name="gear" size={15} />
                  </button>
                </div>
                <div className="flex min-w-0 flex-col">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex gap-7.5">
                      <div>
                        <div className={label}>{t(card.openAmount < 0 ? "invoiceCredit" : "currentInvoice")}</div>
                        <div className="mt-1.75">
                          <Money value={Math.abs(card.openAmount)} size={26} weight={450} display dimOpacity={0.45} />
                        </div>
                      </div>
                      <div>
                        <div className={label}>{t("due")}</div>
                        <div className="mt-2.25 text-base font-bold text-text">{t("dueDay", { day: card.dueDay })}</div>
                        <div className="mt-0.5 text-xs text-faint">{t("closesDay", { day: card.closingDay })}</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.25">
                      <button className={btn} onClick={() => setModal({ type: "invoices", card })}>
                        <Icon name="list" size={15} />
                        {t("invoices")}
                      </button>
                      <button className={btn} onClick={() => setModal({ type: "expense", card })}>
                        <Icon name="plus" size={15} sw={2} />
                        {t("addExpense")}
                      </button>
                      <button
                        className={btnAccent}
                        onClick={() => setModal({ type: "pay", card })}
                        disabled={card.openAmount <= 0}
                      >
                        {t("payInvoice")}
                      </button>
                    </div>
                  </div>

                  <div className="mt-4.5 mb-1.5">
                    <div className="mb-2 flex justify-between">
                      <span className="text-[12.5px] text-muted">{t("limitUsed", { pct: Math.round(pct) })}</span>
                      <span className={`${num} text-[12.5px] text-faint`}>
                        {t("usedOf", { used: fmt0(used), limit: fmt0(card.creditLimit) })}
                      </span>
                    </div>
                    <Bar pct={pct} color={pct > 70 ? "var(--neg)" : "var(--accent)"} height={8} />
                  </div>

                  <div className="mt-3.5 border-t border-border pt-3">
                    <div className={`${label} mb-2`}>{t("openInvoice")}</div>
                    {card.recentExpenses.length === 0 && (
                      <div className="py-2 text-[13px] text-faint">{t("noOpen")}</div>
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
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-semibold text-text">
                            {expense.description}
                          </span>
                          <TagChipList tags={expense.tags} />
                          {expense.notes && (
                            <span className="line-clamp-2 text-xs leading-snug whitespace-pre-wrap text-muted">
                              {expense.notes}
                            </span>
                          )}
                        </span>
                        <span className="hidden text-[12.5px] text-muted sm:inline">
                          {expense.categoryName ?? t("uncategorized")}
                        </span>
                        <span className={`${num} hidden w-13 text-right text-[12.5px] text-faint sm:inline`}>
                          {expense.dayLabel}
                        </span>
                        <span className="w-24 text-right">
                          <Money value={-expense.amount} size={13.5} weight={650} />
                        </span>
                        <button
                          type="button"
                          className={`${iconBtn} size-7 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100`}
                          onClick={() => setTagging(expense)}
                          title={tTags("entry.edit")}
                          aria-label={tTags("entry.editAria", { description: expense.description })}
                        >
                          <Icon name="tag" size={13} />
                        </button>
                        <button
                          className={`${iconBtn} size-7 opacity-0 transition-opacity group-hover:opacity-100 hover:text-neg focus-visible:opacity-100 [@media(hover:none)]:opacity-100`}
                          onClick={() => setExpenseToDelete({ id: expense.id, description: expense.description })}
                          title={t("deleteExpense")}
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
              {pluggy.enabled && connection && (
                <PluggyCardDetails cardId={card.id} snapshot={connection.cardSnapshot} />
              )}
              {pluggy.enabled && (
                <PluggyLinkRow
                  item={connection}
                  configured={pluggy.configured}
                  onConnect={() => setConnectTarget({ id: card.id })}
                />
              )}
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
            {cards.length === 0 ? t("addFirst") : t("addAnother")}
          </span>
          <span className="text-[12.5px] text-faint">{t("addHint")}</span>
        </button>
      </div>
      {connectTarget && (
        <PluggyLinkDialog
          kind="CREDIT_CARD"
          destinations={destinations}
          destinationId={connectTarget.id}
          linkedSourceIds={pluggy.links.map((item) => item.providerAccountId)}
          onClose={() => setConnectTarget(null)}
        />
      )}
      {expenseToDelete && (
        <ConfirmDialog
          title={t("deleteTitle")}
          description={t("deleteDescription", { description: expenseToDelete.description })}
          confirmLabel={tc("actions.delete")}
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
          tags={tags}
          onClose={() => setModal(null)}
        />
      )}
      {tagging && (
        <EntryTagsModal
          source="card"
          entryId={tagging.id}
          description={tagging.description}
          tags={tags}
          value={tagging.tags}
          onClose={() => setTagging(null)}
        />
      )}
      {paymentCard && <PayInvoiceModal card={paymentCard} accounts={accounts} onClose={() => setModal(null)} />}
      {modal?.type === "invoices" && (
        <InvoiceHistoryModal cardId={modal.card.id} cardName={modal.card.name} onClose={() => setModal(null)} />
      )}
    </>
  );
}
