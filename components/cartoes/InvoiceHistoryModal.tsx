"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { loadCardInvoices } from "@/lib/actions/cards";
import type { PaidInvoiceDTO } from "@/lib/cards";
import { num } from "@/lib/ui";
import { MerchantLogo } from "@/components/merchants/MerchantLogo";
import { TagChipList } from "@/components/tags/TagChip";

interface InvoiceHistoryModalProps {
  cardId: string;
  cardName: string;
  onClose: () => void;
}

export function InvoiceHistoryModal({ cardId, cardName, onClose }: InvoiceHistoryModalProps) {
  const t = useTranslations("cards.history");
  const [invoices, setInvoices] = useState<PaidInvoiceDTO[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadCardInvoices(cardId).then((data) => {
      if (active) setInvoices(data);
    });
    return () => {
      active = false;
    };
  }, [cardId]);

  return (
    <Modal title={t("title", { card: cardName })} onClose={onClose}>
      {invoices === null ? (
        <div className="flex justify-center py-10">
          <span className="size-6 animate-spin rounded-full border-[2.5px] border-border border-t-accent" />
        </div>
      ) : invoices.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">{t("empty")}</p>
      ) : (
        <div className="flex max-h-[26rem] flex-col gap-1.5 overflow-y-auto">
          {invoices.map((invoice) => {
            const isOpen = open === invoice.id;
            return (
              <div key={invoice.id} className="rounded-field border border-border bg-surface-2">
                <button
                  className="flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-surface-hover"
                  onClick={() => setOpen(isOpen ? null : invoice.id)}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold text-text">
                      {t("paidOn", { date: invoice.paidLabel })}
                    </div>
                    <div className="text-[11.5px] text-faint">{t("count", { count: invoice.count })}</div>
                  </div>
                  <Money value={invoice.total} size={15} weight={700} />
                  <span className={`text-faint transition-transform ${isOpen ? "rotate-90" : ""}`}>
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M7 4l6 6-6 6" />
                    </svg>
                  </span>
                </button>
                {isOpen && (
                  <div className="border-t border-border px-3.5 py-2">
                    {invoice.expenses.map((expense) => (
                      <div key={expense.id} className="flex items-center gap-3 py-1.5">
                        {expense.merchant && <MerchantLogo merchant={expense.merchant} size={24} />}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] text-text">{expense.description}</span>
                          <TagChipList tags={expense.tags} />
                          {expense.notes && (
                            <span className="line-clamp-2 text-xs leading-snug whitespace-pre-wrap text-muted">
                              {expense.notes}
                            </span>
                          )}
                        </span>
                        <span className="text-[12px] text-muted">{expense.categoryName ?? t("uncategorized")}</span>
                        <span className={`${num} w-12 text-right text-[12px] text-faint`}>{expense.dayLabel}</span>
                        <span className="w-20 text-right">
                          <Money value={-expense.amount} size={12.5} weight={600} color="var(--muted)" />
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
