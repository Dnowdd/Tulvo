"use client";

import { animate, useReducedMotion } from "motion/react";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Wordmark } from "@/components/brand/Logo";
import { MerchantLogo } from "@/components/merchants/MerchantLogo";
import {
  categoryName,
  percent,
  signedMoney,
  signedPercent,
  type RecapTranslator,
  type SummaryItem,
} from "@/components/recap/summary";
import { Icon } from "@/components/ui/Icon";
import type { Locale } from "@/i18n/config";
import { monthName } from "@/lib/dates";
import { fmt0 } from "@/lib/format";
import type { RecapData } from "@/lib/recap-types";

export interface CardProps {
  recap: RecapData;
  t: RecapTranslator;
  locale: Locale;
}

export type CardKey =
  | "intro"
  | "money"
  | "months"
  | "categories"
  | "merchants"
  | "purchase"
  | "subscriptions"
  | "savings"
  | "netWorth"
  | "summary";

export function cardKeys(recap: RecapData): CardKey[] {
  const keys: (CardKey | false)[] = [
    "intro",
    "money",
    recap.mostMonth != null && "months",
    recap.categories.length > 0 && "categories",
    recap.favoriteMerchant != null && "merchants",
    recap.biggestPurchase != null && "purchase",
    recap.subscriptions != null && "subscriptions",
    (recap.jars != null || recap.goalsReached.length > 0) && "savings",
    recap.netWorth != null && "netWorth",
    "summary",
  ];
  return keys.filter((key): key is CardKey => key !== false);
}

export const CARD_BACKGROUND: Record<CardKey, string> = {
  intro: "radial-gradient(120% 70% at 85% 100%, var(--rc-violet), transparent 65%), var(--rc-night)",
  money: "radial-gradient(90% 60% at 0% 0%, var(--rc-grape), transparent 70%), var(--rc-violet)",
  months: "var(--rc-night)",
  categories: "var(--rc-lilac)",
  merchants: "radial-gradient(100% 60% at 100% 0%, var(--rc-violet), transparent 70%), var(--rc-grape)",
  purchase: "var(--rc-mist)",
  subscriptions: "radial-gradient(80% 50% at 50% 100%, var(--rc-grape), transparent 80%), var(--rc-night)",
  savings: "linear-gradient(180deg, var(--rc-violet), var(--rc-grape))",
  netWorth: "var(--rc-night)",
  summary: "linear-gradient(180deg, var(--rc-night), var(--rc-grape))",
};

export const LIGHT_CARDS: CardKey[] = ["categories", "purchase"];

const skew: CSSProperties = { transform: "skewX(-8deg)", transformOrigin: "left bottom" };

function useCountUp(value: number) {
  const reduce = useReducedMotion();
  const [current, setCurrent] = useState(reduce ? value : 0);
  useEffect(() => {
    if (reduce) return;
    const controls = animate(0, value, {
      duration: 1.4,
      ease: [0.16, 1, 0.3, 1],
      delay: 0.15,
      onUpdate: setCurrent,
    });
    return () => controls.stop();
  }, [value, reduce]);
  return reduce ? value : current;
}

function Count({ value, format }: { value: number; format: (value: number) => string }) {
  const current = useCountUp(value);
  return (
    <span aria-label={format(value)}>
      <span aria-hidden="true">{format(current)}</span>
    </span>
  );
}

function Big({ children, size = 15, className = "" }: { children: ReactNode; size?: number; className?: string }) {
  return (
    <p
      className={`inline-block font-display leading-[0.95] font-extrabold tracking-[-0.045em] tabular-nums ${className}`}
      style={{ ...skew, fontSize: `${size}cqw` }}
    >
      {children}
    </p>
  );
}

function Title({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <h2 className={`text-[7.2cqw] leading-[1.08] font-bold tracking-[-0.03em] text-balance ${className}`}>
      {children}
    </h2>
  );
}

function Shell({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`flex h-full flex-col px-[7cqw] pt-[22cqw] pb-[10cqw] ${className}`}>{children}</div>;
}

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function IntroCard({ recap, t }: CardProps) {
  return (
    <Shell className="text-white">
      <Wordmark height={30} className="text-(--rc-mist)" />
      <div className="mt-auto">
        <p className="text-[5cqw] font-semibold text-(--rc-lilac)">
          {recap.inProgress ? t("story.inProgress") : t("cards.intro.kicker")}
        </p>
        <p
          className="-ml-[1.5cqw] font-display text-[40cqw] leading-[0.85] font-extrabold tracking-[-0.06em] text-(--rc-mist)"
          style={skew}
        >
          {recap.year}
        </p>
        <Title className="mt-[5cqw]">{t("cards.intro.title", { year: recap.year })}</Title>
        <p className="mt-[3cqw] max-w-[80cqw] text-[4.4cqw] leading-snug text-white/85">
          {t("cards.intro.body", { count: recap.entries })}
        </p>
      </div>
    </Shell>
  );
}

export function MoneyCard({ recap, t, locale }: CardProps) {
  const { spent, saved, income, savingsRate } = recap.totals;
  const kept = Math.max(saved, 0);
  const spentShare = income > 0 ? Math.min(spent / income, 1) : 1;
  return (
    <Shell className="text-white">
      <p className="text-[6cqw] font-semibold text-(--rc-mist)">{t("cards.money.spent")}</p>
      <Big size={16} className="text-white">
        <Count value={spent} format={fmt0} />
      </Big>
      <p className="mt-[7cqw] text-[6cqw] font-semibold text-(--rc-mist)">
        {saved >= 0 ? t("cards.money.kept") : t("cards.money.lost")}
      </p>
      <Big size={12} className="text-(--rc-mist)">
        <Count value={Math.abs(saved)} format={fmt0} />
      </Big>
      <div className="mt-auto">
        {income > 0 ? (
          <>
            <p className="mb-[3cqw] text-[4.6cqw] font-semibold text-(--rc-mist)">
              {t("cards.money.income", { amount: fmt0(income) })}
            </p>
            <div className="flex h-[4cqw] overflow-hidden rounded-full bg-(--rc-mist)" aria-hidden="true">
              <div className="h-full bg-(--rc-night)" style={{ width: `${spentShare * 100}%` }} />
            </div>
            <div className="mt-[2cqw] flex justify-between text-[3.6cqw] font-semibold text-white/85">
              <span>{t("cards.money.spentBar")}</span>
              {kept > 0 && <span>{t("cards.money.keptBar")}</span>}
            </div>
            {savingsRate != null && savingsRate > 0 && (
              <p className="mt-[5cqw] text-[5.4cqw] leading-snug font-semibold">
                {t("cards.money.rate", { rate: percent(savingsRate, locale) })}
              </p>
            )}
          </>
        ) : (
          <p className="text-[4.6cqw] text-white/85">{t("cards.money.noIncome")}</p>
        )}
      </div>
    </Shell>
  );
}

export function MonthsCard({ recap, t, locale }: CardProps) {
  const reduce = useReducedMotion();
  const max = Math.max(...recap.months.map((row) => row.spent), 1);
  const most = recap.mostMonth!;
  const least = recap.leastMonth;
  return (
    <Shell className="text-white">
      <Title>{t("cards.months.title", { month: cap(monthName(most, locale)) })}</Title>
      <p className="mt-[3cqw] text-[4.6cqw] text-(--rc-lilac)">
        {t("cards.months.most", { amount: fmt0(recap.months[most].spent), month: monthName(most, locale) })}
      </p>
      <figure className="mt-auto" aria-label={t("cards.months.chart")}>
        <div className="flex h-[70cqw] items-end gap-[1.4cqw]">
          {recap.months.map((row) => {
            const tone =
              row.month === most
                ? "bg-(--rc-mist)"
                : row.month === least
                  ? "bg-(--rc-lilac)"
                  : row.spent > 0
                    ? "bg-(--rc-grape)"
                    : "bg-white/8";
            return (
              <div key={row.month} className="flex h-full flex-1 flex-col justify-end">
                <div
                  className={`w-full origin-bottom rounded-t-[1.6cqw] ${tone} ${reduce ? "" : "animate-[rc-grow_0.9s_cubic-bezier(0.16,1,0.3,1)_both]"}`}
                  style={{
                    height: `${Math.max((row.spent / max) * 100, row.spent > 0 ? 3 : 1.5)}%`,
                    animationDelay: `${0.1 + row.month * 0.04}s`,
                  }}
                />
              </div>
            );
          })}
        </div>
        <div className="mt-[2cqw] flex gap-[1.4cqw]" aria-hidden="true">
          {recap.months.map((row) => (
            <span
              key={row.month}
              className={`flex-1 text-center text-[3.2cqw] font-semibold ${row.month === most ? "text-white" : "text-white/60"}`}
            >
              {monthName(row.month, locale, "short").charAt(0).toUpperCase()}
            </span>
          ))}
        </div>
      </figure>
      {least != null && (
        <p className="mt-[6cqw] text-[4.6cqw] leading-snug text-white/85">
          {t("cards.months.least", { month: cap(monthName(least, locale)), amount: fmt0(recap.months[least].spent) })}
        </p>
      )}
    </Shell>
  );
}

export function CategoriesCard({ recap, t, locale }: CardProps) {
  const reduce = useReducedMotion();
  const max = recap.categories[0]?.spent ?? 1;
  return (
    <Shell className="text-(--rc-night)">
      <Title>{t("cards.categories.title")}</Title>
      <ol className="mt-auto flex flex-col gap-[5cqw]">
        {recap.categories.map((row, index) => (
          <li key={row.name ?? "none"} className="flex items-start gap-[4cqw]">
            <span
              className="w-[9cqw] flex-none font-display text-[10cqw] leading-[0.9] font-extrabold tracking-[-0.05em] text-(--rc-violet)"
              style={skew}
            >
              {index + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-[3cqw]">
                <span className="truncate text-[5.2cqw] font-bold">{categoryName(row.name, t)}</span>
                <span className="flex-none text-[4.2cqw] font-semibold tabular-nums">{fmt0(row.spent)}</span>
              </span>
              <span className="mt-[1.6cqw] block h-[2.2cqw] overflow-hidden rounded-full bg-(--rc-night)/12">
                <span
                  className={`block h-full origin-left rounded-full bg-(--rc-night) ${reduce ? "" : "animate-[rc-fill_1s_cubic-bezier(0.16,1,0.3,1)_both]"}`}
                  style={{ width: `${(row.spent / max) * 100}%`, animationDelay: `${0.15 + index * 0.08}s` }}
                />
              </span>
              <span className="mt-[1.2cqw] block text-[3.6cqw] font-medium text-(--rc-night)/75">
                {t("cards.categories.share", { share: percent(row.share, locale) })}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </Shell>
  );
}

export function MerchantsCard({ recap, t }: CardProps) {
  const favorite = recap.favoriteMerchant!;
  const top = recap.topMerchant;
  const same = top?.merchant.id === favorite.merchant.id;
  return (
    <Shell className="text-white">
      <Title>{t("cards.merchants.title")}</Title>
      <div className="mt-[10cqw] flex flex-col items-start gap-[5cqw]">
        <span className="rounded-full ring-[1.6cqw] ring-white/15">
          <MerchantLogo merchant={favorite.merchant} size={112} />
        </span>
        <Big size={12} className="max-w-full truncate pr-[2cqw] text-white">
          {favorite.merchant.name}
        </Big>
        <p className="text-[5cqw] font-semibold text-(--rc-mist)">
          {t("cards.merchants.favoriteBody", {
            visits: t("cards.merchants.visits", { count: favorite.visits }),
            amount: fmt0(favorite.spent),
          })}
        </p>
      </div>
      <div className="mt-auto border-t border-white/20 pt-[5cqw]">
        {same || !top ? (
          <p className="text-[4.6cqw] text-white/85">{t("cards.merchants.same", { amount: fmt0(favorite.spent) })}</p>
        ) : (
          <>
            <p className="text-[4.2cqw] font-semibold text-(--rc-lilac)">{t("cards.merchants.topTitle")}</p>
            <div className="mt-[3cqw] flex items-center gap-[3.5cqw]">
              <MerchantLogo merchant={top.merchant} size={48} />
              <span className="min-w-0 flex-1 truncate text-[5.4cqw] font-bold">{top.merchant.name}</span>
              <span className="text-[5cqw] font-bold tabular-nums">{fmt0(top.spent)}</span>
            </div>
          </>
        )}
      </div>
    </Shell>
  );
}

export function PurchaseCard({ recap, t, locale }: CardProps) {
  const purchase = recap.biggestPurchase!;
  const date = new Date(`${purchase.date}T00:00:00Z`).toLocaleDateString(locale, {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  return (
    <Shell className="text-(--rc-night)">
      <Title>{t("cards.purchase.title")}</Title>
      <div className="mt-auto">
        {purchase.merchant && (
          <div className="mb-[6cqw]">
            <MerchantLogo merchant={purchase.merchant} size={72} />
          </div>
        )}
        <Big size={17} className="text-(--rc-violet)">
          <Count value={purchase.amount} format={fmt0} />
        </Big>
        <p className="mt-[4cqw] text-[7cqw] leading-tight font-bold tracking-[-0.02em] text-balance">
          {purchase.description}
        </p>
        <p className="mt-[2cqw] text-[4.6cqw] font-medium text-(--rc-night)/75">{t("cards.purchase.on", { date })}</p>
      </div>
    </Shell>
  );
}

export function SubscriptionsCard({ recap, t }: CardProps) {
  const subs = recap.subscriptions!;
  const months = new Set(recap.months.filter((row) => row.spent > 0).map((row) => row.month)).size || 1;
  return (
    <Shell className="text-white">
      <div className="text-(--rc-lilac)" aria-hidden="true">
        <Icon name="repeat" size={64} sw={1.6} />
      </div>
      <div className="mt-auto">
        <Title>{t("cards.subscriptions.title")}</Title>
        <Big size={17} className="mt-[3cqw] text-(--rc-mist)">
          <Count value={subs.total} format={fmt0} />
        </Big>
        <p className="mt-[5cqw] text-[5cqw] font-semibold text-white">
          {t("cards.subscriptions.body", { charges: subs.charges, services: subs.services })}
        </p>
        <p className="mt-[2cqw] text-[4.6cqw] text-white/80">
          {t("cards.subscriptions.monthly", { amount: fmt0(subs.total / months) })}
        </p>
      </div>
    </Shell>
  );
}

export function SavingsCard({ recap, t }: CardProps) {
  const jars = recap.jars;
  const goals = recap.goalsReached;
  return (
    <Shell className="text-white">
      {jars ? (
        <>
          <Title>{jars.growth >= 0 ? t("cards.savings.title") : t("cards.savings.shrank")}</Title>
          <Big size={16} className="mt-[3cqw] text-(--rc-mist)">
            <Count value={Math.abs(jars.growth)} format={(value) => signedMoney(jars.growth >= 0 ? value : -value)} />
          </Big>
          <p className="mt-[4cqw] text-[4.8cqw] text-white/85">
            {t("cards.savings.body", { start: fmt0(jars.start), end: fmt0(jars.end) })}
          </p>
          {jars.deposited > 0 && (
            <p className="mt-[1.5cqw] text-[4.8cqw] font-semibold">
              {t("cards.savings.deposited", { amount: fmt0(jars.deposited) })}
            </p>
          )}
        </>
      ) : (
        <Title>{t("cards.savings.noJars")}</Title>
      )}
      {goals.length > 0 && (
        <div className="mt-auto">
          <p className="text-[4.6cqw] font-semibold text-(--rc-lilac)">
            {t("cards.savings.goals", { count: goals.length })}
          </p>
          <ul className="mt-[3cqw] flex flex-wrap gap-[2.4cqw]">
            {goals.map((name) => (
              <li
                key={name}
                className="inline-flex items-center gap-[2cqw] rounded-full bg-(--rc-mist) px-[4cqw] py-[2.2cqw] text-[4.4cqw] font-bold text-(--rc-night)"
              >
                <Icon name="check" size={16} sw={2.4} />
                {name}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Shell>
  );
}

function Spark({ series }: { series: number[] }) {
  const reduce = useReducedMotion();
  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min || 1;
  const points = series.map((value, index) => [
    (index / Math.max(series.length - 1, 1)) * 100,
    46 - ((value - min) / span) * 40,
  ]);
  const line = points.map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
  return (
    <svg
      viewBox="0 0 100 50"
      preserveAspectRatio="none"
      className={`h-[40cqw] w-full overflow-visible ${reduce ? "" : "animate-[rc-reveal_1.6s_cubic-bezier(0.16,1,0.3,1)_0.2s_both]"}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="rc-spark" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--rc-violet)" stopOpacity="0.7" />
          <stop offset="1" stopColor="var(--rc-violet)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L100 50 L0 50 Z`} fill="url(#rc-spark)" />
      <path
        d={line}
        fill="none"
        stroke="var(--rc-lilac)"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        style={{ strokeWidth: 3 }}
      />
    </svg>
  );
}

export function NetWorthCard({ recap, t, locale }: CardProps) {
  const net = recap.netWorth!;
  return (
    <Shell className="text-white">
      <Title>{net.change >= 0 ? t("cards.netWorth.up") : t("cards.netWorth.down")}</Title>
      <Big size={16} className="mt-[3cqw] text-(--rc-mist)">
        <Count value={Math.abs(net.change)} format={(value) => signedMoney(net.change >= 0 ? value : -value)} />
      </Big>
      {net.changePct != null && (
        <p className="mt-[3cqw] text-[5.4cqw] font-semibold text-(--rc-lilac)">
          {t("cards.netWorth.pct", { pct: signedPercent(net.changePct, locale) })}
        </p>
      )}
      <div className="-mx-[7cqw] mt-auto">
        <Spark series={net.series} />
      </div>
      <p className="mt-[5cqw] text-[4.6cqw] leading-snug text-white/85">
        {t(recap.inProgress ? "cards.netWorth.body" : "cards.netWorth.bodyClosed", {
          start: fmt0(net.start),
          end: fmt0(net.end),
        })}
      </p>
    </Shell>
  );
}

export function SummaryCard({ recap, t, items }: CardProps & { items: SummaryItem[] }) {
  return (
    <Shell className="pb-[calc(7cqw+124px)] text-white @min-[440px]:pb-[calc(7cqw+64px)]">
      <Wordmark height={30} className="text-(--rc-mist)" />
      <p
        className="mt-[8cqw] -ml-[1cqw] font-display text-[30cqw] leading-[0.85] font-extrabold tracking-[-0.06em] text-(--rc-mist)"
        style={skew}
      >
        {recap.year}
      </p>
      <p className="mt-[4cqw] text-[6cqw] font-bold text-(--rc-lilac)">
        {t("cards.summary.title", { year: recap.year })}
      </p>
      <dl className="mt-auto grid grid-cols-2 gap-x-[5cqw] gap-y-[6cqw]">
        {items.map((item) => (
          <div key={item.key} className="min-w-0 border-t border-white/20 pt-[2.5cqw]">
            <dt className="truncate text-[3.8cqw] font-semibold text-(--rc-lilac)">{item.label}</dt>
            <dd className="mt-[1cqw] line-clamp-2 text-[5.6cqw] leading-tight font-extrabold tracking-[-0.03em] tabular-nums">
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
    </Shell>
  );
}
