"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { LogoMark } from "@/components/brand/Logo";
import { Icon } from "@/components/ui/Icon";

const listeners = new Set<() => void>();
const storageKey = (year: number) => `tulvo:recap-banner:${year}`;

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function RecapBanner({ year, current }: { year: number; current: boolean }) {
  const t = useTranslations("recap.banner");
  const dismissed = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(storageKey(year)) === "1",
    () => false,
  );
  if (dismissed) return null;

  const dismiss = () => {
    localStorage.setItem(storageKey(year), "1");
    listeners.forEach((listener) => listener());
  };

  return (
    <section className="mf-note relative mb-4 flex flex-wrap items-center gap-x-5 gap-y-3 overflow-hidden rounded-card p-4 pr-14 shadow-card md:p-5 md:pr-16">
      <LogoMark size={44} />
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="font-display text-[19px] leading-tight font-semibold md:text-[21px]">{t("title", { year })}</h2>
        <p className="mt-1 text-[13.5px] text-muted">{current ? t("body") : t("bodyPast")}</p>
      </div>
      <Link
        href={`/retrospectiva?ano=${year}&de=painel`}
        className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <PlayIcon />
        {t("play", { year })}
      </Link>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t("dismiss")}
        className="absolute top-3 right-3 flex size-9 cursor-pointer items-center justify-center rounded-full text-muted transition hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-white"
      >
        <Icon name="close" size={16} sw={2} />
      </button>
    </section>
  );
}

function PlayIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true" fill="currentColor">
      <path d="M3.5 2.2v9.6a.8.8 0 0 0 1.2.7l7.6-4.8a.8.8 0 0 0 0-1.4L4.7 1.5a.8.8 0 0 0-1.2.7Z" />
    </svg>
  );
}
