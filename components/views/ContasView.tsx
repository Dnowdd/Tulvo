"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AccountModal } from "@/components/contas/AccountModal";
import type { ImportAccount, ImportCategory } from "@/components/extrato/import/ImportReview";
import { StatementImport } from "@/components/extrato/import/StatementImport";
import { PluggyBalanceComparison } from "@/components/pluggy/PluggyBalanceComparison";
import { PluggyManagementLinks } from "@/components/pluggy/PluggyConnectionLinks";
import { PluggyLinkDialog } from "@/components/pluggy/PluggyLinkDialog";
import { PluggyLinkRow, type LinkedSource } from "@/components/pluggy/PluggyLinkRow";
import { Sparkline } from "@/components/charts/Sparkline";
import { AddBtn } from "@/components/ui/AddBtn";
import { BankBadge } from "@/components/ui/BankBadge";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import type { BankAccountDTO } from "@/lib/account-types";
import type { BankAccountWithSpark } from "@/lib/bank-accounts";
import { btn, card, emptyIc, iconBtn, link, num, page, statGrid } from "@/lib/ui";

interface ContasViewProps {
  accounts: BankAccountWithSpark[];
  delta30d: number;
  pluggy: { enabled: boolean; configured: boolean; links: LinkedSource[]; categories: ImportCategory[]; ai: boolean };
}

type ModalState = { open: false } | { open: true; account: BankAccountDTO | null };

export function ContasView({ accounts, delta30d, pluggy }: ContasViewProps) {
  const tp = useTranslations("pluggy.links");
  const t = useTranslations("accounts.view");
  const tt = useTranslations("accounts.types");
  const coverageText = useTranslations("pluggyCoverage");
  const cashText = useTranslations("cashProjection");
  const [modal, setModal] = useState<ModalState>({ open: false });
  const [connectTarget, setConnectTarget] = useState<{ id?: string } | null>(null);
  const [review, setReview] = useState<{ id: string; newAccount?: ImportAccount } | null>(null);
  const connectButton = useRef<HTMLButtonElement>(null);
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  const getReturnFocus = useCallback(() => {
    const trigger = reviewTrigger.current;
    return trigger?.isConnected && !trigger.disabled ? trigger : connectButton.current;
  }, []);
  const connected = new Map(pluggy.links.map((item) => [item.bankAccountId, item]));
  const destinations = accounts
    .filter((account) => !connected.has(account.id))
    .map(({ id, name, bank, balance }) => ({ id, name, detail: bank, balance }));
  const total = accounts.reduce((s, a) => s + a.balance, 0);
  const reserva = accounts.filter((a) => a.type === "POUPANCA").reduce((s, a) => s + a.balance, 0);
  const sub = accounts.length === 0 ? t("empty") : t("connected", { count: accounts.length });
  const newReviewAccount = review?.newAccount;
  const reviewAccounts =
    newReviewAccount && !accounts.some(({ id }) => id === newReviewAccount.id)
      ? [...accounts, newReviewAccount]
      : accounts;

  function connect(trigger: HTMLButtonElement, id?: string) {
    reviewTrigger.current = trigger;
    setConnectTarget({ id });
  }

  function openBankReview(id: string, trigger: HTMLButtonElement) {
    reviewTrigger.current = trigger;
    setReview({ id });
  }

  function openFirstReview(id: string, newAccount?: ImportAccount) {
    requestAnimationFrame(() => setReview({ id, newAccount }));
  }

  return (
    <>
      <div className={page}>
        <PageHeader title={t("title")} sub={sub}>
          <Link className={btn} href="/open-finance/cash-projection">
            {cashText("title")}
          </Link>
          {pluggy.enabled &&
            (pluggy.configured ? (
              <button ref={connectButton} className={btn} onClick={(event) => connect(event.currentTarget)}>
                <Icon name="plug" size={16} />
                {tp("connectBank")}
              </button>
            ) : (
              <Link className={btn} href="/conta#meu-pluggy">
                <Icon name="plug" size={16} />
                {tp("setup")}
              </Link>
            ))}
          <AddBtn onClick={() => setModal({ open: true, account: null })}>{t("add")}</AddBtn>
        </PageHeader>
        {pluggy.enabled && <PluggyManagementLinks />}

        <div className={statGrid}>
          <Stat label={t("stats.total")} span={4}>
            <Money value={total} size={30} weight={450} display dimOpacity={0.45} />
          </Stat>
          <Stat label={t("stats.reserve")} span={4} foot={t("stats.reserveFoot")}>
            <Money value={reserva} size={30} weight={450} display dimOpacity={0.45} />
          </Stat>
          <Stat label={t("stats.delta")} span={4} foot={t("stats.deltaFoot")}>
            <Money
              value={delta30d}
              size={30}
              weight={450}
              display
              dimOpacity={0.45}
              color={delta30d > 0 ? "var(--pos)" : delta30d < 0 ? "var(--neg)" : "var(--text)"}
            />
          </Stat>
        </div>

        <div className={statGrid}>
          {accounts.map((account) => (
            <section
              className={`${card} col-span-12 scroll-mt-24 md:col-span-6`}
              id={`conta-${account.id}`}
              key={account.id}
            >
              <div className="flex items-center gap-3.25">
                <BankBadge bank={account.bank} hue={account.hue} size={42} />
                <div className="min-w-0 flex-1">
                  <div className="text-[15.5px] font-bold text-text">{account.name}</div>
                  <div className="text-[12.5px] text-muted">
                    {account.bank} · {tt(account.type)}
                  </div>
                </div>
                <button
                  className={`${iconBtn} size-8.5`}
                  onClick={() => setModal({ open: true, account })}
                  aria-label={t("editTitle")}
                >
                  <Icon name="gear" size={15} />
                </button>
              </div>

              <div className="mt-5 mb-1.5 flex items-end justify-between gap-3">
                <div>
                  <div className="mb-1 text-[12.5px] font-semibold text-faint">{t("available")}</div>
                  <Money value={account.balance} size={28} weight={450} display dimOpacity={0.45} />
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
                  {account.last4 ? `•••• ${account.last4}` : t("noNumber")}
                </span>
                <span className="flex flex-wrap justify-end gap-2">
                  <Link className={link} href={{ pathname: "/extrato", query: { conta: account.id } }}>
                    {t("statement")}
                  </Link>
                  {pluggy.enabled && connected.has(account.id) && (
                    <Link
                      className={link}
                      href={{ pathname: "/open-finance/coverage", query: { linkId: connected.get(account.id)?.id } }}
                    >
                      {coverageText("view")}
                    </Link>
                  )}
                </span>
              </div>
              {pluggy.enabled && (
                <PluggyLinkRow
                  item={connected.get(account.id)}
                  configured={pluggy.configured}
                  onConnect={(trigger) => connect(trigger, account.id)}
                  onBankReview={openBankReview}
                />
              )}
              {pluggy.enabled && (
                <PluggyBalanceComparison item={connected.get(account.id)} configured={pluggy.configured} />
              )}
            </section>
          ))}

          <button
            className="col-span-12 flex min-h-37.5 cursor-pointer flex-col items-center justify-center gap-3 rounded-card border-[1.5px] border-dashed border-border-strong bg-transparent p-(--pad) text-muted md:col-span-6"
            onClick={() => setModal({ open: true, account: null })}
          >
            <div className={emptyIc}>
              <Icon name="plus" size={22} sw={2} />
            </div>
            <span className="text-[14.5px] font-semibold text-text">
              {accounts.length === 0 ? t("addFirst") : t("addAnother")}
            </span>
            <span className="text-[12.5px] text-faint">{t("addHint")}</span>
          </button>
        </div>
      </div>
      {connectTarget && (
        <PluggyLinkDialog
          kind="BANK"
          destinations={destinations}
          destinationId={connectTarget.id}
          linkedSourceIds={pluggy.links.map((item) => item.providerAccountId)}
          onClose={() => setConnectTarget(null)}
          onHistoryReady={openFirstReview}
        />
      )}
      {review && (
        <StatementImport
          key={review.id}
          accounts={reviewAccounts}
          categories={pluggy.categories}
          pluggyReviewLinkId={review.id}
          ai={pluggy.ai}
          onClose={() => setReview(null)}
          getReturnFocus={getReturnFocus}
          doneLabel={tp("backToAccounts")}
        />
      )}
      {modal.open && <AccountModal account={modal.account} onClose={() => setModal({ open: false })} />}
    </>
  );
}
