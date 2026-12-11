"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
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
  const stored = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(STORAGE_KEY) === "1",
    () => true,
  );
  const [hidden, setHidden] = useState(false);

  const steps: Step[] = [
    {
      done: hasAccount,
      title: "Cadastre sua primeira conta",
      description: "Conta corrente, poupança ou carteira, com o saldo de hoje.",
      href: "/contas",
      cta: "Adicionar conta",
      icon: "wallet",
    },
    {
      done: hasTransaction,
      title: "Traga seus lançamentos",
      description: "Importe o extrato do banco em CSV ou registre à mão.",
      href: hasAccount ? "/extrato?importar=1" : "/extrato",
      cta: "Importar extrato",
      icon: "list",
    },
    {
      done: hasCard,
      title: "Adicione seus cartões",
      description: "Acompanhe faturas, limite e vencimentos.",
      href: "/cartoes",
      cta: "Adicionar cartão",
      icon: "card",
    },
    {
      done: hasGoal,
      title: "Defina um objetivo",
      description: "Crie uma meta ou um cofrinho para guardar dinheiro.",
      href: "/metas",
      cta: "Criar meta",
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
            Boas-vindas, {firstName}! Vamos montar seu panorama.
          </h2>
          <p className="mt-1 text-sm text-muted">
            {completed} de {steps.length} passos concluídos. Leva poucos minutos.
          </p>
        </div>
        <button
          type="button"
          onClick={hide}
          className="cursor-pointer rounded-field px-2.5 py-1.5 text-[12.5px] font-semibold text-muted transition hover:bg-surface-hover hover:text-text"
        >
          Ocultar
        </button>
      </div>
      <div
        className="relative h-1.5 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={completed}
        aria-label="Progresso dos primeiros passos"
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
                <span className="text-xs font-bold tracking-[0.04em] text-faint uppercase">Passo {index + 1}</span>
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
