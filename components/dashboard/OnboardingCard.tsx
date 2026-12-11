"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "@/components/ui/Icon";
import { card } from "@/lib/ui";

const STORAGE_KEY = "mf-onboarding-hidden";

function subscribe(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

interface Step {
  done: boolean;
  title: string;
  description: string;
  href: string;
  cta: string;
  icon: IconName;
}

export function OnboardingCard({
  name,
  hasAccount,
  hasTransaction,
  hasCard,
  hasGoal,
}: {
  name: string;
  hasAccount: boolean;
  hasTransaction: boolean;
  hasCard: boolean;
  hasGoal: boolean;
}) {
  const t = useTranslations("dashboard.onboarding");
  const stored = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(STORAGE_KEY) === "1",
    () => true,
  );
  const [hidden, setHidden] = useState(false);

  const steps: Step[] = [
    {
      done: hasAccount,
      title: t("steps.account.title"),
      description: t("steps.account.description"),
      href: "/contas",
      cta: t("steps.account.cta"),
      icon: "wallet",
    },
    {
      done: hasTransaction,
      title: t("steps.transactions.title"),
      description: t("steps.transactions.description"),
      href: hasAccount ? "/extrato?importar=1" : "/extrato",
      cta: t("steps.transactions.cta"),
      icon: "list",
    },
    {
      done: hasCard,
      title: t("steps.cards.title"),
      description: t("steps.cards.description"),
      href: "/cartoes",
      cta: t("steps.cards.cta"),
      icon: "card",
    },
    {
      done: hasGoal,
      title: t("steps.goal.title"),
      description: t("steps.goal.description"),
      href: "/metas",
      cta: t("steps.goal.cta"),
      icon: "target",
    },
  ];

  const completed = steps.filter((step) => step.done).length;
  if (stored || hidden || completed === steps.length) return null;
  const firstName = name.trim().split(/\s+/)[0];
  const nextIndex = steps.findIndex((step) => !step.done);

  const hide = () => {
    localStorage.setItem(STORAGE_KEY, "1");
    setHidden(true);
  };

  return (
    <section className={`${card} relative col-span-12 gap-5 overflow-hidden`} aria-labelledby="onboarding-title">
      <span className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-accent-soft opacity-70 blur-[60px]" />
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="onboarding-title" className="text-lg font-bold tracking-tight text-text">
            {t("title", { name: firstName })}
          </h2>
          <p className="mt-1 text-sm text-muted">{t("progress", { completed, total: steps.length })}</p>
        </div>
        <button
          type="button"
          onClick={hide}
          className="cursor-pointer rounded-field px-2.5 py-1.5 text-[12.5px] font-semibold text-muted transition hover:bg-surface-hover hover:text-text"
        >
          {t("hide")}
        </button>
      </div>
      <div
        className="relative h-1.5 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={completed}
        aria-label={t("progressLabel")}
      >
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-500"
          style={{ width: `${(completed / steps.length) * 100}%` }}
        />
      </div>
      <ol className="relative grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((step, index) => {
          const current = index === nextIndex;
          return (
            <li
              key={step.title}
              className={`flex flex-col gap-3 rounded-field border p-4 transition ${
                current ? "border-accent/40 bg-surface shadow-card" : "border-border bg-surface-2"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex size-8 items-center justify-center rounded-[9px] ${
                    step.done ? "bg-pos-soft text-pos" : "bg-accent-soft text-accent-soft-text"
                  }`}
                >
                  <Icon name={step.done ? "check" : step.icon} size={16} sw={step.done ? 2.2 : 1.8} />
                </span>
                <span className="text-xs font-bold text-faint">{t("step", { number: index + 1 })}</span>
              </div>
              <div className="flex-1">
                <div className={`text-sm font-bold ${step.done ? "text-muted line-through" : "text-text"}`}>
                  {step.title}
                </div>
                <div className="mt-1 text-[13px] leading-snug text-muted">{step.description}</div>
              </div>
              {!step.done && (
                <Link
                  href={step.href}
                  className={`inline-flex h-9 w-fit items-center gap-1.5 rounded-[20px] px-3.5 text-[13px] font-semibold transition active:scale-[0.97] ${
                    current
                      ? "bg-accent text-accent-text hover:brightness-[1.07]"
                      : "border border-border bg-surface text-text hover:bg-surface-hover"
                  }`}
                >
                  {step.cta}
                  <Icon name="chevron" size={12} sw={2.2} />
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
