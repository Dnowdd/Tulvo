"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CancelModal } from "@/components/assinaturas/CancelModal";
import { ChargeModal } from "@/components/assinaturas/ChargeModal";
import { SubscriptionDetailModal } from "@/components/assinaturas/SubscriptionDetailModal";
import {
  SubscriptionRecurrences,
  type RecurrencesData,
  type SubscriptionSuggestion,
} from "@/components/assinaturas/SubscriptionRecurrences";
import {
  SubscriptionModal,
  type SubscriptionAccount,
  type SubscriptionCategory,
} from "@/components/assinaturas/SubscriptionModal";
import { MerchantLogo } from "@/components/merchants/MerchantLogo";
import { initialHue, useIntroBadge } from "@/components/assinaturas/badges";
import { AddBtn } from "@/components/ui/AddBtn";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Segmented } from "@/components/ui/Segmented";
import { Stat } from "@/components/ui/Stat";
import type { Locale } from "@/i18n/config";
import { deleteSubscription } from "@/lib/actions/subscriptions";
import { hueColor, hueSoft } from "@/lib/colors";
import { fmt } from "@/lib/format";
import type { CardOption } from "@/lib/statement-options";
import { billingRule, intervalLabel, relativeDays, shortDate, shortMonth } from "@/lib/subscription-schedule";
import type { MerchantDTO } from "@/lib/merchants/types";
import type { SubscriptionDTO, SubscriptionsData } from "@/lib/subscriptions";
import { card, emptyIc, page, statGrid } from "@/lib/ui";

type ModalState =
  | { type: "new"; suggestion?: SubscriptionSuggestion }
  | {
      type: "edit" | "reactivate" | "detail" | "charge" | "cancel" | "delete";
      id: string;
      suggestedAmountCents?: number;
    }
  | null;

type ListFilter = "all" | "cancel";

interface AssinaturasViewProps {
  data: SubscriptionsData;
  recurrences: RecurrencesData;
  categories: SubscriptionCategory[];
  accounts: SubscriptionAccount[];
  cards: CardOption[];
}

function Avatar({ name, merchant, faded = false }: { name: string; merchant: MerchantDTO | null; faded?: boolean }) {
  const hue = initialHue(name);
  if (merchant) {
    return (
      <span className={`flex flex-none ${faded ? "opacity-60 grayscale" : ""}`}>
        <MerchantLogo merchant={merchant} size={40} />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`flex size-10 flex-none items-center justify-center rounded-full text-[15px] font-bold ${faded ? "opacity-60 grayscale" : ""}`}
      style={{ background: hueSoft(hue), color: hueColor(hue) }}
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

export function AssinaturasView({ data, recurrences, categories, accounts, cards }: AssinaturasViewProps) {
  const router = useRouter();
  const t = useTranslations("subscriptions.view");
  const tc = useTranslations("common");
  const locale = useLocale() as Locale;
  const [modal, setModal] = useState<ModalState>(null);
  const [filter, setFilter] = useState<ListFilter>("all");
  const all = [...data.active, ...data.canceled];
  const current = modal && modal.type !== "new" ? all.find((item) => item.id === modal.id) : undefined;
  const year = new Date().getFullYear();
  const visible = filter === "cancel" ? data.active.filter((item) => item.cancelReminder) : data.active;
  const open = (type: Exclude<NonNullable<ModalState>["type"], "new">, item: SubscriptionDTO) =>
    setModal({ type, id: item.id });
  const close = () => setModal(null);
  const withAccess = data.canceled.filter((item) => item.hasAccess);
  const fullyCanceled = data.canceled.filter((item) => !item.hasAccess);
  const timeline = [
    ...data.upcoming.map((charge) => ({ ...charge, accessEnd: false })),
    ...withAccess
      .filter((item) => item.accessDaysLeft! <= 60)
      .map((item) => ({
        subscriptionId: item.id,
        name: item.name,
        date: item.accessUntil!,
        amount: 0,
        daysUntil: item.accessDaysLeft!,
        overdue: false,
        intro: null,
        accessEnd: true,
      })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));

  const isEmpty = all.length === 0;

  return (
    <div className={page}>
      <PageHeader title={t("title")} sub={t("subtitle")}>
        <AddBtn onClick={() => setModal({ type: "new" })}>{t("new")}</AddBtn>
      </PageHeader>

      <SubscriptionRecurrences
        data={recurrences}
        subscriptions={data.active}
        onReview={(suggestion) => setModal({ type: "new", suggestion })}
        onReviewPrice={(id, suggestedAmountCents) => setModal({ type: "edit", id, suggestedAmountCents })}
      />

      {isEmpty ? (
        <section className={`${card} col-span-12`}>
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <div className={emptyIc}>
              <Icon name="repeat" size={26} sw={1.8} />
            </div>
            <span className="text-base font-semibold text-text">{t("empty.title")}</span>
            <span className="max-w-96 text-[13px] leading-relaxed text-muted">{t("empty.description")}</span>
            <button
              className="mt-1 flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:brightness-[1.07] active:scale-[0.97]"
              onClick={() => setModal({ type: "new" })}
            >
              <Icon name="plus" size={16} sw={2.1} />
              {t("empty.add")}
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className={statGrid}>
            <Stat label={t("stats.monthly")} foot={t("stats.monthlyFoot")}>
              <Money value={data.monthly} size={30} weight={450} display dimOpacity={0.45} />
            </Stat>
            <Stat label={t("stats.yearly")} foot={t("stats.yearlyFoot")}>
              <Money value={data.yearly} size={30} weight={450} display dimOpacity={0.45} />
            </Stat>
            <Stat label={t("stats.next30")} foot={t("stats.next30Foot", { count: data.next30Count })}>
              <Money value={data.next30} size={30} weight={450} display dimOpacity={0.45} />
            </Stat>
            <Stat label={t("stats.paidYear", { year })} foot={t("stats.paidYearFoot")}>
              <Money value={data.paidThisYear} size={30} weight={450} display dimOpacity={0.45} />
            </Stat>
          </div>

          {data.toCancel > 0 && (
            <div
              role="status"
              className="flex flex-wrap items-center gap-3 rounded-card border border-warn/40 bg-warn-soft px-5 py-3.5 text-text"
            >
              <span className="text-warn" aria-hidden="true">
                <Icon name="help" size={20} />
              </span>
              <p className="min-w-0 flex-1 text-sm leading-relaxed">
                <strong className="font-bold">{t("banner.title", { count: data.toCancel })}</strong>{" "}
                {data.active
                  .filter((item) => item.cancelReminder)
                  .slice(0, 3)
                  .map((item) => t("banner.item", { name: item.name, when: relativeDays(item.daysUntil, locale) }))
                  .join(" · ")}
              </p>
              {filter !== "cancel" && (
                <button
                  type="button"
                  className="h-9 cursor-pointer rounded-[20px] border border-warn/50 bg-surface px-3.5 text-[13px] font-semibold text-text transition hover:bg-surface-hover"
                  onClick={() => setFilter("cancel")}
                >
                  {t("banner.show")}
                </button>
              )}
            </div>
          )}

          <div className={statGrid}>
            <section className={`${card} col-span-12 lg:col-span-8`}>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[15px] font-bold text-text">{t("active.title", { count: data.active.length })}</h2>
                {data.toCancel > 0 && (
                  <Segmented
                    value={filter}
                    options={[
                      { value: "all", label: t("active.filterAll") },
                      { value: "cancel", label: t("active.filterCancel", { count: data.toCancel }) },
                    ]}
                    onChange={setFilter}
                  />
                )}
              </div>
              {visible.length === 0 ? (
                <p className="py-8 text-center text-sm text-faint">{t("active.empty")}</p>
              ) : (
                <ul className="-mx-2 flex flex-col">
                  {visible.map((item) => (
                    <SubscriptionRow
                      key={item.id}
                      item={item}
                      onOpen={() => open("detail", item)}
                      onCharge={() => open("charge", item)}
                      onCancel={() => open("cancel", item)}
                    />
                  ))}
                </ul>
              )}
            </section>

            <section className={`${card} col-span-12 lg:col-span-4`}>
              <h2 className="mb-1 text-[15px] font-bold text-text">{t("upcoming.title")}</h2>
              <p className="mb-3 text-xs text-faint">{t("upcoming.range")}</p>
              {timeline.length === 0 ? (
                <p className="py-6 text-center text-sm text-faint">{t("upcoming.empty")}</p>
              ) : (
                <ol className="flex flex-col gap-0.5">
                  {timeline.slice(0, 14).map((charge) => (
                    <li key={`${charge.subscriptionId}-${charge.date}-${charge.accessEnd}`}>
                      <button
                        type="button"
                        className="-mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded-field px-2 py-2 text-left transition-colors hover:bg-surface-hover"
                        onClick={() => setModal({ type: "detail", id: charge.subscriptionId })}
                      >
                        <span
                          className={`flex w-11 flex-none flex-col items-center rounded-[9px] border py-1 leading-none ${charge.overdue ? "border-warn/50 bg-warn-soft text-warn" : charge.accessEnd ? "border-dashed border-border-strong text-muted" : "border-border bg-surface-2 text-text"}`}
                        >
                          <span className="text-[15px] font-bold tabular-nums">{charge.date.slice(8, 10)}</span>
                          <span className="mt-0.5 text-[10px] font-semibold uppercase">
                            {shortMonth(charge.date, locale)}
                          </span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block truncate text-[13.5px] font-semibold ${charge.accessEnd ? "text-muted" : "text-text"}`}
                          >
                            {charge.name}
                          </span>
                          <span className={`block text-xs ${charge.overdue ? "text-warn" : "text-faint"}`}>
                            {charge.accessEnd
                              ? t("upcoming.accessEnds", { when: relativeDays(charge.daysUntil, locale) })
                              : charge.overdue
                                ? t("upcoming.awaiting")
                                : relativeDays(charge.daysUntil, locale)}
                            {charge.intro === "FREE" || charge.intro === "PREPAID"
                              ? ` · ${t("upcoming.alreadyPaid")}`
                              : charge.intro === "DISCOUNT"
                                ? ` · ${t("upcoming.promo")}`
                                : ""}
                          </span>
                        </span>
                        <span
                          className={`text-[13.5px] font-semibold tabular-nums ${charge.accessEnd ? "text-faint" : "text-text"}`}
                        >
                          {charge.accessEnd
                            ? t("upcoming.canceled")
                            : charge.amount === 0
                              ? t("upcoming.free")
                              : fmt(charge.amount)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          {withAccess.length > 0 && (
            <section className={`${card} col-span-12 border-dashed`}>
              <h2 className="mb-1 text-[15px] font-bold text-text">
                {t("withAccess.title", { count: withAccess.length })}
              </h2>
              <p className="mb-2 text-xs text-faint">{t("withAccess.description")}</p>
              <ul className="-mx-2 flex flex-col">
                {withAccess.map((item) => (
                  <CanceledRow
                    key={item.id}
                    item={item}
                    onOpen={() => open("detail", item)}
                    onReactivate={() => open("reactivate", item)}
                  />
                ))}
              </ul>
            </section>
          )}

          {fullyCanceled.length > 0 && (
            <section className={`${card} col-span-12`}>
              <h2 className="mb-1 text-[15px] font-bold text-muted">
                {t("canceled.title", { count: fullyCanceled.length })}
              </h2>
              <p className="mb-2 text-xs text-faint">{t("canceled.description")}</p>
              <ul className="-mx-2 flex flex-col">
                {fullyCanceled.map((item) => (
                  <CanceledRow
                    key={item.id}
                    item={item}
                    onOpen={() => open("detail", item)}
                    onReactivate={() => open("reactivate", item)}
                  />
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {modal?.type === "new" && (
        <SubscriptionModal
          mode="new"
          subscription={null}
          suggestion={modal.suggestion}
          categories={categories}
          accounts={accounts}
          cards={cards}
          onClose={close}
        />
      )}
      {current && (modal?.type === "edit" || modal?.type === "reactivate") && (
        <SubscriptionModal
          mode={modal.type}
          subscription={current}
          suggestedAmountCents={modal.suggestedAmountCents}
          categories={categories}
          accounts={accounts}
          cards={cards}
          onClose={close}
        />
      )}
      {current && modal?.type === "detail" && (
        <SubscriptionDetailModal
          subscription={current}
          onClose={close}
          onCharge={() => open("charge", current)}
          onEdit={() => open("edit", current)}
          onCancel={() => open("cancel", current)}
          onReactivate={() => open("reactivate", current)}
          onDelete={() => open("delete", current)}
        />
      )}
      {current && modal?.type === "charge" && <ChargeModal subscription={current} onClose={close} />}
      {current && modal?.type === "cancel" && <CancelModal subscription={current} onClose={close} />}
      {current && modal?.type === "delete" && (
        <ConfirmDialog
          title={t("delete.title", { name: current.name })}
          description={t("delete.description")}
          confirmLabel={tc("actions.delete")}
          onClose={close}
          onConfirm={async () => {
            await deleteSubscription(current.id);
            router.refresh();
            close();
          }}
        />
      )}
    </div>
  );
}

function CanceledRow({
  item,
  onOpen,
  onReactivate,
}: {
  item: SubscriptionDTO;
  onOpen: () => void;
  onReactivate: () => void;
}) {
  const t = useTranslations("subscriptions.view.row");
  const locale = useLocale() as Locale;
  return (
    <li className="flex items-center gap-3 rounded-field px-2 py-2.5">
      <Avatar name={item.name} merchant={item.merchant} faded={!item.hasAccess} />
      <button type="button" className="min-w-0 flex-1 cursor-pointer text-left" onClick={onOpen}>
        <span className="flex flex-wrap items-center gap-1.5">
          <span
            className={`truncate text-[14px] font-semibold ${item.hasAccess ? "text-text" : "text-faint line-through decoration-faint"}`}
          >
            {item.name}
          </span>
          {item.hasAccess && (
            <span className="rounded-md border border-dashed border-border-strong px-1.75 py-0.5 text-[10.5px] font-bold text-muted">
              {t("accessUntilBadge", { date: shortDate(item.accessUntil!, locale) })}
            </span>
          )}
        </span>
        <span className="block text-xs text-faint">
          {fmt(item.amount)} {intervalLabel(item.intervalUnit, item.intervalCount, locale)}
          {item.canceledAt ? ` · ${t("canceledOn", { date: shortDate(item.canceledAt, locale) })}` : ""}
          {!item.hasAccess && item.accessUntil
            ? ` · ${t("accessUntil", { date: shortDate(item.accessUntil, locale) })}`
            : ""}
        </span>
      </button>
      <button
        type="button"
        className="flex h-9 cursor-pointer items-center gap-1.5 rounded-[20px] bg-accent-soft px-3.5 text-[13px] font-semibold text-accent-soft-text transition hover:brightness-[0.97]"
        onClick={onReactivate}
      >
        <Icon name="repeat" size={14} />
        {t("reactivate")}
      </button>
    </li>
  );
}

function SubscriptionRow({
  item,
  onOpen,
  onCharge,
  onCancel,
}: {
  item: SubscriptionDTO;
  onOpen: () => void;
  onCharge: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("subscriptions.view.row");
  const locale = useLocale() as Locale;
  const introBadge = useIntroBadge();
  const badge = introBadge(item);
  const due = item.daysUntil <= 0;
  return (
    <li
      className={`flex items-center gap-3 rounded-field px-2 py-3 transition-colors hover:bg-surface-hover ${item.overdue ? "bg-warn-soft/60" : ""}`}
    >
      <Avatar name={item.name} merchant={item.merchant} />
      <button type="button" className="min-w-0 flex-1 cursor-pointer text-left" onClick={onOpen}>
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-[14.5px] font-bold text-text">{item.name}</span>
          {item.plan && <span className="truncate text-[12.5px] text-muted">{item.plan}</span>}
          {badge && (
            <span className={`rounded-md px-1.75 py-0.5 text-[10.5px] font-bold ${badge.className}`}>
              {badge.label}
            </span>
          )}
          {item.cancelReminder && (
            <span className="rounded-md bg-warn-soft px-1.75 py-0.5 text-[10.5px] font-bold text-warn">
              {t("forCancel")}
            </span>
          )}
        </span>
        <span className="mt-0.5 block truncate text-xs text-faint">
          {fmt(item.amount)} {intervalLabel(item.intervalUnit, item.intervalCount, locale)} ·{" "}
          {billingRule(item.intervalUnit, item.billingDay, item.nextChargeDate, locale)}
          {item.cardName ? ` · ${item.cardName}` : item.accountName ? ` · ${item.accountName}` : ""}
        </span>
      </button>
      <div className="hidden flex-none text-right sm:block">
        <div className={`text-[13.5px] font-semibold ${item.overdue ? "text-warn" : "text-text"}`}>
          {shortDate(item.nextChargeDate, locale)}
        </div>
        <div className={`text-xs ${item.overdue ? "text-warn" : "text-faint"}`}>
          {item.overdue ? t("notConfirmed") : relativeDays(item.daysUntil, locale)}
          {" · "}
          {item.nextAmount === 0 ? t("free") : fmt(item.nextAmount)}
        </div>
      </div>
      {item.cancelReminder && (
        <button
          type="button"
          className="flex h-9 flex-none cursor-pointer items-center gap-1.5 rounded-[20px] border border-warn/50 bg-warn-soft px-3 text-[13px] font-semibold text-text transition hover:brightness-[0.97]"
          onClick={onCancel}
        >
          <Icon name="close" size={14} />
          {t("alreadyCanceled")}
        </button>
      )}
      {due && (
        <button
          type="button"
          className="flex h-9 flex-none cursor-pointer items-center gap-1.5 rounded-[20px] bg-accent-soft px-3 text-[13px] font-semibold text-accent-soft-text transition hover:brightness-[0.97]"
          onClick={onCharge}
        >
          <Icon name="check" size={14} />
          {t("confirm")}
        </button>
      )}
    </li>
  );
}
