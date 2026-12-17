"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import {
  CARD_BACKGROUND,
  CategoriesCard,
  IntroCard,
  LIGHT_CARDS,
  MerchantsCard,
  MoneyCard,
  MonthsCard,
  NetWorthCard,
  PurchaseCard,
  SavingsCard,
  SubscriptionsCard,
  SummaryCard,
  cardKeys,
  type CardKey,
  type CardProps,
} from "@/components/recap/RecapCards";
import { downloadBlob, renderShareImage } from "@/components/recap/share-image";
import { summaryItems } from "@/components/recap/summary";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/ToastProvider";
import type { Locale } from "@/i18n/config";
import { MIN_ACTIVE_MONTHS, MIN_SPENDING_ENTRIES } from "@/lib/recap-math";
import type { RecapPageData } from "@/lib/recap-types";

const DURATION = 7000;
const HOLD_MS = 220;
const SWIPE_PX = 50;

const subscribe = () => () => {};

const RETURN_PATHS: Record<string, string> = { painel: "/", relatorios: "/relatorios" };

const CARDS: Record<Exclude<CardKey, "summary">, (props: CardProps) => ReactNode> = {
  intro: IntroCard,
  money: MoneyCard,
  months: MonthsCard,
  categories: CategoriesCard,
  merchants: MerchantsCard,
  purchase: PurchaseCard,
  subscriptions: SubscriptionsCard,
  savings: SavingsCard,
  netWorth: NetWorthCard,
};

const chromeBtn =
  "flex size-10 cursor-pointer items-center justify-center rounded-full transition-[background,transform] duration-200 active:scale-[0.92] focus-visible:outline-2 focus-visible:outline-offset-2";

export function RecapView({ data, from }: { data: RecapPageData; from?: string }) {
  const router = useRouter();
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const returnTo = RETURN_PATHS[from ?? ""] ?? "/relatorios";
  const close = () => router.push(returnTo);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  if (!mounted) return null;
  return createPortal(
    <div className="rc-story fixed inset-0 z-[200] flex items-center justify-center bg-[oklch(0.14_0.04_282)] font-ui">
      {data.recap.enough ? <Story data={data} onClose={close} /> : <Empty data={data} from={from} onClose={close} />}
    </div>,
    document.body,
  );
}

function Frame({
  children,
  label,
  className = "",
  ref,
}: {
  children: ReactNode;
  label: string;
  className?: string;
  ref?: Ref<HTMLElement>;
}) {
  return (
    <section
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className={`@container relative h-dvh w-full overflow-hidden outline-none select-none sm:aspect-[9/16] sm:h-[min(92dvh,1000px)] sm:w-auto sm:rounded-[28px] sm:shadow-[0_40px_120px_-30px_oklch(0.52_0.23_280/0.6)] ${className}`}
    >
      {children}
    </section>
  );
}

function Empty({ data, from, onClose }: { data: RecapPageData; from?: string; onClose: () => void }) {
  const t = useTranslations("recap");
  const { year } = data.recap;
  const others = data.years.filter((option) => option !== year);
  const suffix = from ? `&de=${from}` : "";
  const closeRef = useRef<HTMLButtonElement>(null);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape") onClose();
  });
  useEffect(() => {
    closeRef.current?.focus();
    const handler = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  return (
    <Frame label={t("story.label", { year })} className="text-white">
      <div className="absolute inset-0" style={{ background: CARD_BACKGROUND.intro }} />
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        aria-label={t("story.close")}
        className={`${chromeBtn} absolute top-4 right-4 z-10 bg-white/12 text-white hover:bg-white/20 focus-visible:outline-white`}
      >
        <Icon name="close" size={18} sw={2} />
      </button>
      <div className="relative flex h-full flex-col px-[7cqw] pt-[22cqw] pb-[10cqw]">
        <p
          className="-ml-[1.5cqw] font-display text-[40cqw] leading-[0.85] font-extrabold tracking-[-0.06em] text-white/25"
          style={{ transform: "skewX(-8deg)", transformOrigin: "left bottom" }}
          aria-hidden="true"
        >
          {year}
        </p>
        <div className="mt-auto">
          <h2 className="text-[7.2cqw] leading-[1.08] font-bold tracking-[-0.03em] text-balance">
            {t("empty.title", { year })}
          </h2>
          <p className="mt-[3cqw] text-[4.4cqw] leading-snug text-white/85">
            {t("empty.body", { entries: MIN_SPENDING_ENTRIES, months: MIN_ACTIVE_MONTHS })}
          </p>
          <div className="mt-[7cqw] flex flex-wrap gap-2.5">
            <Link
              href="/extrato"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-(--rc-mist) px-5 text-[14px] font-semibold text-(--rc-night) transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <Icon name="plus" size={16} sw={2} />
              {t("empty.statement")}
            </Link>
          </div>
          {others.length > 0 && (
            <div className="mt-[6cqw]">
              <p className="text-[3.8cqw] font-semibold text-(--rc-lilac)">{t("empty.other")}</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {others.map((option) => (
                  <Link
                    key={option}
                    href={`/retrospectiva?ano=${option}${suffix}`}
                    className="inline-flex h-9 items-center rounded-full bg-white/12 px-4 text-[13.5px] font-semibold text-white transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white"
                  >
                    {option}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </Frame>
  );
}

function Story({ data, onClose }: { data: RecapPageData; onClose: () => void }) {
  const t = useTranslations("recap");
  const locale = useLocale() as Locale;
  const toast = useToast();
  const reduce = useReducedMotion() ?? false;
  const recap = data.recap;
  const keys = useMemo(() => cardKeys(recap), [recap]);
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [holding, setHolding] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);
  const press = useRef<{ x: number; y: number; at: number } | null>(null);
  const elapsed = useRef(0);
  const frameRef = useRef<HTMLElement>(null);
  const key = keys[index];
  const last = index === keys.length - 1;
  const items = useMemo(() => summaryItems(recap, hidden, t, locale), [recap, hidden, t, locale]);
  const light = LIGHT_CARDS.includes(key);
  const running = !reduce && !paused && !holding && !pageHidden && !last;

  const go = (next: number) => {
    const target = Math.max(0, Math.min(keys.length - 1, next));
    if (target === index) return;
    setDirection(target > index ? 1 : -1);
    setIndex(target);
    elapsed.current = 0;
    setProgress(0);
  };
  const advance = useEffectEvent(() => go(index + 1));

  useEffect(() => {
    if (!running) return;
    let frame = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      elapsed.current += now - previous;
      previous = now;
      if (elapsed.current >= DURATION) {
        advance();
        return;
      }
      setProgress(elapsed.current / DURATION);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running, index]);

  useEffect(() => {
    const onVisibility = () => setPageHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      go(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      go(index - 1);
    } else if (event.key === " " && !target?.closest("button, a, input, [role=switch]")) {
      event.preventDefault();
      setPaused((value) => !value);
    }
  });

  useEffect(() => {
    frameRef.current?.focus();
    const handler = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    press.current = { x: event.clientX, y: event.clientY, at: performance.now() };
    setHolding(true);
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = press.current;
    press.current = null;
    setHolding(false);
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      go(index + (dx < 0 ? 1 : -1));
      return;
    }
    if (performance.now() - start.at > HOLD_MS || Math.abs(dx) > 10 || Math.abs(dy) > 10) return;
    const box = event.currentTarget.getBoundingClientRect();
    go(index + (event.clientX - box.left < box.width * 0.33 ? -1 : 1));
  };
  const onPointerCancel = () => {
    press.current = null;
    setHolding(false);
  };

  const download = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const blob = await renderShareImage({
        year: recap.year,
        title: t("cards.summary.title", { year: recap.year }),
        items,
      });
      downloadBlob(blob, t("share.file", { year: recap.year }));
    } catch {
      toast(t("share.failed"));
    } finally {
      setBusy(false);
    }
  };

  const props: CardProps = { recap, t, locale };
  const Card = key === "summary" ? null : CARDS[key];
  const tone = light
    ? "bg-(--rc-night)/12 text-(--rc-night) hover:bg-(--rc-night)/20 focus-visible:outline-(--rc-night)"
    : "bg-white/12 text-white hover:bg-white/20 focus-visible:outline-white";
  const enter = reduce ? { opacity: 0 } : { opacity: 0, x: direction * 40, scale: 0.98 };
  const exit = reduce ? { opacity: 0 } : { opacity: 0, x: direction * -40, scale: 0.98 };

  return (
    <div className="flex h-full w-full items-center justify-center sm:h-auto sm:w-auto sm:gap-6">
      <button
        type="button"
        onClick={() => go(index - 1)}
        disabled={index === 0}
        aria-label={t("story.previous")}
        className={`${chromeBtn} hidden bg-white/10 text-white hover:bg-white/18 focus-visible:outline-white disabled:cursor-default disabled:opacity-0 sm:flex`}
      >
        <span className="flex rotate-180">
          <Icon name="chevron" size={18} sw={2} />
        </span>
      </button>
      <Frame ref={frameRef} label={t("story.label", { year: recap.year })}>
        <motion.div
          className="absolute inset-0"
          animate={{ background: CARD_BACKGROUND[key] }}
          transition={{ duration: reduce ? 0 : 0.5 }}
        />
        <div
          className="absolute inset-0 touch-pan-y"
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onPointerLeave={onPointerCancel}
          onContextMenu={(event) => event.preventDefault()}
        >
          <AnimatePresence initial={false} mode="popLayout" custom={direction}>
            <motion.div
              key={key}
              className="absolute inset-0"
              initial={enter}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={exit}
              transition={{ duration: reduce ? 0.2 : 0.45, ease: [0.22, 1, 0.36, 1] }}
              aria-live="polite"
            >
              {Card ? <Card {...props} /> : <SummaryCard {...props} items={items} />}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-3 pt-3">
          <div
            className="flex gap-1"
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={keys.length}
            aria-valuenow={index + 1}
            aria-label={t("story.progress", { current: index + 1, total: keys.length })}
          >
            {keys.map((item, i) => (
              <span
                key={item}
                className={`h-[3px] flex-1 overflow-hidden rounded-full ${light ? "bg-(--rc-night)/20" : "bg-white/25"}`}
              >
                <span
                  className={`block h-full origin-left rounded-full ${light ? "bg-(--rc-night)" : "bg-white"}`}
                  style={{ transform: `scaleX(${i < index ? 1 : i > index ? 0 : reduce || last ? 1 : progress})` }}
                />
              </span>
            ))}
          </div>
          <div className="pointer-events-auto mt-3 flex items-center justify-end gap-2">
            {!reduce && !last && (
              <button
                type="button"
                onClick={() => setPaused((value) => !value)}
                aria-label={paused ? t("story.play") : t("story.pause")}
                aria-pressed={paused}
                className={`${chromeBtn} ${tone}`}
              >
                {paused ? <PlayGlyph /> : <PauseGlyph />}
              </button>
            )}
            <button type="button" onClick={onClose} aria-label={t("story.close")} className={`${chromeBtn} ${tone}`}>
              <Icon name="close" size={18} sw={2} />
            </button>
          </div>
        </div>

        {key === "summary" && (
          <div className="absolute inset-x-0 bottom-0 z-10 flex flex-wrap gap-2.5 px-[7cqw] pb-[7cqw]">
            <ShareControls hidden={hidden} setHidden={setHidden} busy={busy} onDownload={download} />
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          {t("story.progress", { current: index + 1, total: keys.length })}
          {paused ? `. ${t("story.paused")}` : ""}
        </p>
      </Frame>
      <div className="hidden w-10 flex-col items-center gap-4 sm:flex">
        <button
          type="button"
          onClick={() => go(index + 1)}
          disabled={last}
          aria-label={t("story.next")}
          className={`${chromeBtn} bg-white/10 text-white hover:bg-white/18 focus-visible:outline-white disabled:cursor-default disabled:opacity-0`}
        >
          <Icon name="chevron" size={18} sw={2} />
        </button>
      </div>
    </div>
  );
}

function ShareControls({
  hidden,
  setHidden,
  busy,
  onDownload,
}: {
  hidden: boolean;
  setHidden: (value: boolean) => void;
  busy: boolean;
  onDownload: () => void;
}) {
  const t = useTranslations("recap.share");
  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={hidden}
        onClick={() => setHidden(!hidden)}
        title={t("hideHint")}
        className="inline-flex h-11 cursor-pointer items-center gap-3 rounded-full bg-white/12 pr-5 pl-2 text-[14px] font-semibold text-white backdrop-blur transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <span
          aria-hidden="true"
          className={`flex h-7 w-12 items-center rounded-full p-1 transition-colors ${hidden ? "bg-(--rc-mist)" : "bg-white/25"}`}
        >
          <span
            className={`size-5 rounded-full transition-transform duration-200 ${hidden ? "translate-x-5 bg-(--rc-violet)" : "bg-white"}`}
          />
        </span>
        {t("hide")}
      </button>
      <button
        type="button"
        onClick={onDownload}
        disabled={busy}
        className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-(--rc-mist) px-5 text-[14px] font-semibold text-(--rc-night) transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-wait disabled:opacity-70"
      >
        {busy ? (
          <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        ) : (
          <Icon name="arrow-down" size={16} sw={2} />
        )}
        {busy ? t("busy") : t("download")}
      </button>
    </>
  );
}

function PauseGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="currentColor">
      <rect x="2.5" y="1.5" width="3" height="11" rx="1" />
      <rect x="8.5" y="1.5" width="3" height="11" rx="1" />
    </svg>
  );
}

function PlayGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="currentColor">
      <path d="M3.5 2.2v9.6a.8.8 0 0 0 1.2.7l7.6-4.8a.8.8 0 0 0 0-1.4L4.7 1.5a.8.8 0 0 0-1.2.7Z" />
    </svg>
  );
}
