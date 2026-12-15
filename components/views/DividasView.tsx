"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { DebtModal } from "@/components/dividas/DebtModal";
import { SettleDebtModal } from "@/components/dividas/SettleDebtModal";
import { AddBtn } from "@/components/ui/AddBtn";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { reopenDebt } from "@/lib/actions/debts";
import type { DebtDTO, DebtsData } from "@/lib/debts";
import type { AccountOption } from "@/lib/transactions";
import { btn, card, emptyIc, iconBtn, num, page, statGrid, tag } from "@/lib/ui";

type ModalState = { type: "new" } | { type: "edit"; debt: DebtDTO } | { type: "settle"; debt: DebtDTO } | null;

interface DividasViewProps {
  data: DebtsData;
  accounts: AccountOption[];
  pluggyEnabled: boolean;
}

export function DividasView({ data, accounts, pluggyEnabled }: DividasViewProps) {
  const router = useRouter();
  const t = useTranslations("debts.view");
  const tLoans = useTranslations("pluggyLoans");
  const [modal, setModal] = useState<ModalState>(null);
  const { pending, settled, toReceive, toPay, net } = data;

  const handleReopen = async (debt: DebtDTO) => {
    if (!window.confirm(t("reopenConfirm", { name: debt.counterpart }))) return;
    await reopenDebt(debt.id);
    router.refresh();
  };

  const isEmpty = pending.length === 0 && settled.length === 0;

  return (
    <div className={page}>
      <PageHeader title={t("title")} sub={t("subtitle")}>
        {pluggyEnabled && (
          <Link href="/open-finance/loans" className={btn}>
            {tLoans("open")}
          </Link>
        )}
        <AddBtn onClick={() => setModal({ type: "new" })}>{t("newDebt")}</AddBtn>
      </PageHeader>

      {isEmpty ? (
        <section className={`${card} col-span-12`}>
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <div className={emptyIc}>
              <Icon name="debt" size={26} sw={1.8} />
            </div>
            <span className="text-base font-semibold text-text">{t("empty.title")}</span>
            <span className="max-w-80 text-[13px] leading-relaxed text-muted">{t("empty.description")}</span>
            <button
              className="mt-1 flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:brightness-[1.07] active:scale-[0.97]"
              onClick={() => setModal({ type: "new" })}
            >
              <Icon name="plus" size={16} sw={2.1} />
              {t("empty.action")}
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className={statGrid}>
            <Stat label={t("stats.toReceive")} span={4} foot={t("stats.toReceiveFoot")}>
              <Money value={toReceive} size={30} weight={450} display dimOpacity={0.45} color="var(--pos)" />
            </Stat>
            <Stat label={t("stats.toPay")} span={4} foot={t("stats.toPayFoot")}>
              <Money value={toPay} size={30} weight={450} display dimOpacity={0.45} color="var(--neg)" />
            </Stat>
            <Stat label={t("stats.net")} span={4} foot={t("stats.netFoot")}>
              <Money
                value={net}
                size={30}
                weight={450}
                display
                dimOpacity={0.45}
                color={net >= 0 ? "var(--pos)" : "var(--neg)"}
              />
            </Stat>
          </div>

          {pending.length > 0 && (
            <div className={statGrid}>
              {pending.map((debt) => {
                const receiving = debt.kind === "A_RECEBER";
                return (
                  <section className={`${card} col-span-12 md:col-span-6`} key={debt.id}>
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <span className={`${tag} ${receiving ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg"}`}>
                          {receiving ? t("kinds.A_RECEBER") : t("kinds.A_PAGAR")}
                        </span>
                        <div className="mt-2 truncate text-base leading-tight font-bold text-text">
                          {debt.counterpart}
                        </div>
                        {debt.description && (
                          <div className="mt-0.5 truncate text-[12.5px] text-muted">{debt.description}</div>
                        )}
                      </div>
                      <button
                        className={`${iconBtn} size-8`}
                        onClick={() => setModal({ type: "edit", debt })}
                        title={t("debt.edit")}
                        aria-label={t("debt.editNamed", { name: debt.counterpart })}
                      >
                        <Icon name="edit" size={15} />
                      </button>
                    </div>

                    <div className="mt-3.5 mb-1">
                      <Money
                        value={debt.amount}
                        size={26}
                        weight={450}
                        display
                        dimOpacity={0.45}
                        color={receiving ? "var(--pos)" : "var(--neg)"}
                      />
                    </div>
                    <div className="text-[12.5px]">
                      {debt.dueLabel ? (
                        <span className={debt.overdue ? "font-semibold text-neg" : "text-faint"}>
                          {debt.overdue
                            ? t("debt.overdue", { date: debt.dueLabel })
                            : t("debt.due", { date: debt.dueLabel })}
                        </span>
                      ) : (
                        <span className="text-faint">{t("debt.noDue")}</span>
                      )}
                    </div>

                    <div className="mt-4 border-t border-border pt-3.5">
                      <button
                        className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.75 rounded-[20px] bg-accent-soft text-[13px] font-semibold text-accent-soft-text transition hover:brightness-[0.97] active:scale-[0.98]"
                        onClick={() => setModal({ type: "settle", debt })}
                      >
                        <Icon name="debt" size={15} />
                        {receiving ? t("debt.markReceived") : t("debt.markPaid")}
                      </button>
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {settled.length > 0 && (
            <section className={`${card} col-span-12`}>
              <div className="mb-1 text-[12.5px] font-semibold text-faint">{t("settled.title")}</div>
              {settled.map((debt) => {
                const receiving = debt.kind === "A_RECEBER";
                return (
                  <div className="group -mx-2 flex items-center gap-3 rounded-field px-2 py-2.5" key={debt.id}>
                    <span
                      className={`flex size-8 flex-none items-center justify-center rounded-[9px] ${receiving ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg"}`}
                    >
                      <Icon name="debt" size={15} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-semibold text-text">{debt.counterpart}</div>
                      <div className="text-[11.5px] text-faint">
                        {receiving
                          ? t("settled.received", { date: debt.settledLabel ?? "" })
                          : t("settled.paid", { date: debt.settledLabel ?? "" })}
                      </div>
                    </div>
                    <Money value={debt.amount} size={13.5} weight={650} color="var(--muted)" />
                    <button
                      className={`${num} ml-1 cursor-pointer rounded-full px-2.5 py-1 text-[12px] font-semibold text-faint opacity-0 transition group-hover:opacity-100 hover:bg-surface-hover hover:text-text focus-visible:opacity-100 [@media(hover:none)]:opacity-100`}
                      onClick={() => handleReopen(debt)}
                    >
                      {t("settled.reopen")}
                    </button>
                  </div>
                );
              })}
            </section>
          )}
        </>
      )}

      {modal?.type === "new" && <DebtModal debt={null} onClose={() => setModal(null)} />}
      {modal?.type === "edit" && <DebtModal debt={modal.debt} onClose={() => setModal(null)} />}
      {modal?.type === "settle" && (
        <SettleDebtModal debt={modal.debt} accounts={accounts} onClose={() => setModal(null)} />
      )}
    </div>
  );
}
