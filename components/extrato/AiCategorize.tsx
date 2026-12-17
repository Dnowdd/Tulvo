"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useShell } from "@/components/layout/ShellProvider";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { Select } from "@/components/ui/Select";
import {
  applyEntryCategories,
  suggestEntryCategories,
  type CategorizeReview,
  type CategorizeReviewItem,
} from "@/lib/actions/ai-categorize";
import { saveImportRule } from "@/lib/actions/import-rules";
import { CATEGORIZE_BATCH_SIZE, deriveRuleOffers, type RuleOffer } from "@/lib/ai/categorize";
import { hueColor } from "@/lib/colors";
import type { CategoryOption } from "@/lib/transactions";
import { btn, btnBrand, link } from "@/lib/ui";

const DISMISS_KEY = "tulvo:ai-categorize-dismissed";
const DISMISS_EVENT = "tulvo:ai-categorize-dismissed";

function subscribeDismissed(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(DISMISS_EVENT, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(DISMISS_EVENT, notify);
  };
}

function readDismissed() {
  const stored = Number(window.localStorage.getItem(DISMISS_KEY));
  return Number.isFinite(stored) && stored > 0 ? stored : 0;
}

const itemKey = (item: { source: string; id: string }) => `${item.source}:${item.id}`;

export function AiCategorizeBanner({ count, ai, onOpen }: { count: number; ai: boolean; onOpen: () => void }) {
  const t = useTranslations("ai.categorize");
  const { data } = useShell();
  const dismissed = useSyncExternalStore(subscribeDismissed, readDismissed, () => 0);

  if (count === 0 || count <= dismissed) return null;

  const dismiss = () => {
    window.localStorage.setItem(DISMISS_KEY, String(count));
    window.dispatchEvent(new Event(DISMISS_EVENT));
  };

  return (
    <section
      aria-label={t("banner.aria")}
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card border border-border bg-surface px-4 py-3.5 shadow-card sm:px-5"
    >
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-soft-text"
      >
        <Icon name="sparkle" size={18} />
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm font-semibold text-text">{t("banner.title", { count })}</p>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
          {ai ? t("banner.body") : data.ai.canEdit ? t("banner.off") : t("banner.demo")}
        </p>
      </div>
      <div className={`flex items-center gap-2 ${ai || data.ai.canEdit ? "max-sm:w-full max-sm:justify-end" : ""}`}>
        {ai ? (
          <button type="button" className={`${btnBrand} !h-9 !px-3.5 !text-[13px]`} onClick={onOpen}>
            <Icon name="sparkle" size={15} />
            {t("banner.action")}
          </button>
        ) : (
          data.ai.canEdit && (
            <Link href="/conta" prefetch={false} className={`${link} bg-surface-2 text-text`}>
              {t("banner.configure")}
              <Icon name="external" size={13} />
            </Link>
          )
        )}
        <button
          type="button"
          onClick={dismiss}
          className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          aria-label={t("banner.dismiss")}
          title={t("banner.dismiss")}
        >
          <Icon name="close" size={14} />
        </button>
      </div>
    </section>
  );
}

type Phase =
  | { step: "loading" }
  | { step: "error"; message: string }
  | { step: "review"; review: CategorizeReview }
  | { step: "done"; applied: number; skipped: number; offers: RuleOffer[]; remaining: number };

type RuleState = "idle" | "saving" | "saved" | { error: string };

export function AiCategorizeModal({ categories, onClose }: { categories: CategoryOption[]; onClose: () => void }) {
  const t = useTranslations("ai.categorize");
  const [phase, setPhase] = useState<Phase>({ step: "loading" });
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [rules, setRules] = useState<Record<string, RuleState>>({});
  const seen = useRef<string[]>([]);
  const ruleKeys = useRef<Set<string>>(new Set());
  const started = useRef(false);

  async function load() {
    setPhase({ step: "loading" });
    setApplyError(null);
    const result = await suggestEntryCategories(seen.current);
    if (!result.ok) return setPhase({ step: "error", message: result.error });
    const review = result.data;
    ruleKeys.current = new Set(review.ruleKeys);
    const nextPicks: Record<string, string> = {};
    const nextSelected = new Set<string>();
    for (const item of review.items) {
      if (item.categoryId) nextPicks[itemKey(item)] = item.categoryId;
      if (item.categoryId && item.level !== "low") nextSelected.add(itemKey(item));
    }
    setPicks(nextPicks);
    setSelected(nextSelected);
    setRules({});
    setPhase({ step: "review", review });
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  });

  async function apply(review: CategorizeReview) {
    const chosen = review.items.filter((item) => selected.has(itemKey(item)) && picks[itemKey(item)]);
    if (chosen.length === 0) return;
    setApplying(true);
    setApplyError(null);
    const result = await applyEntryCategories(
      chosen.map((item) => ({ id: item.id, source: item.source, categoryId: picks[itemKey(item)] })),
    );
    setApplying(false);
    if (!result.ok) return setApplyError(result.error);
    seen.current = [...seen.current, ...review.items.map((item) => item.id)];
    const offers = deriveRuleOffers(
      chosen.map((item) => ({ source: item.source, description: item.description, categoryId: picks[itemKey(item)] })),
      ruleKeys.current,
    );
    setPhase({
      step: "done",
      ...result.data,
      offers,
      remaining: review.more,
    });
  }

  async function createRule(offer: RuleOffer) {
    const key = `${offer.scope}|${offer.operator}|${offer.pattern}`;
    setRules((current) => ({ ...current, [key]: "saving" }));
    const result = await saveImportRule({
      scope: offer.scope,
      operator: offer.operator,
      pattern: offer.pattern,
      enabled: true,
      categoryId: offer.categoryId,
    });
    setRules((current) => ({ ...current, [key]: result.ok ? "saved" : { error: result.error } }));
  }

  const busy = applying || Object.values(rules).includes("saving");

  return (
    <Modal title={t("modal.title")} description={t("modal.description")} onClose={onClose} busy={busy} wide>
      {phase.step === "loading" && <LoadingState />}
      {phase.step === "error" && (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-sm font-semibold text-neg">
            {phase.message}
          </p>
          <button type="button" className={btn} onClick={() => void load()}>
            <Icon name="refresh" size={15} />
            {t("modal.retry")}
          </button>
        </div>
      )}
      {phase.step === "review" && (
        <ReviewStep
          review={phase.review}
          categories={categories}
          picks={picks}
          selected={selected}
          applying={applying}
          error={applyError}
          onPick={(item, categoryId) => {
            setPicks((current) => ({ ...current, [itemKey(item)]: categoryId }));
            setSelected((current) => new Set(current).add(itemKey(item)));
          }}
          onToggle={(item) =>
            setSelected((current) => {
              const next = new Set(current);
              if (next.has(itemKey(item))) next.delete(itemKey(item));
              else next.add(itemKey(item));
              return next;
            })
          }
          onSelect={setSelected}
          onApply={() => void apply(phase.review)}
          onCancel={onClose}
        />
      )}
      {phase.step === "done" && (
        <DoneStep
          phase={phase}
          categories={categories}
          rules={rules}
          onCreateRule={(offer) => void createRule(offer)}
          onNext={() => void load()}
          onClose={onClose}
          busy={busy}
        />
      )}
    </Modal>
  );
}

function LoadingState() {
  const t = useTranslations("ai.categorize.modal");
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3">
      <p className="flex items-center gap-2 text-sm font-medium text-muted">
        <span className="animate-pulse text-accent">
          <Icon name="sparkle" size={16} />
        </span>
        {t("loading", { count: CATEGORIZE_BATCH_SIZE })}
      </p>
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="h-14 animate-pulse rounded-field bg-surface-2" />
      ))}
    </div>
  );
}

function ConfidenceBadge({ level }: { level: CategorizeReviewItem["level"] }) {
  const t = useTranslations("ai.categorize.confidence");
  if (!level) return null;
  const tone =
    level === "high"
      ? "bg-pos-soft text-pos"
      : level === "medium"
        ? "bg-accent-soft text-accent-soft-text"
        : "bg-warn-soft text-warn";
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${tone}`}>{t(level)}</span>
  );
}

function ReviewStep({
  review,
  categories,
  picks,
  selected,
  applying,
  error,
  onPick,
  onToggle,
  onSelect,
  onApply,
  onCancel,
}: {
  review: CategorizeReview;
  categories: CategoryOption[];
  picks: Record<string, string>;
  selected: Set<string>;
  applying: boolean;
  error: string | null;
  onPick: (item: CategorizeReviewItem, categoryId: string) => void;
  onToggle: (item: CategorizeReviewItem) => void;
  onSelect: (next: Set<string>) => void;
  onApply: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("ai.categorize.modal");
  const tc = useTranslations("common");
  const byId = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const groups = useMemo(() => {
    const map = new Map<string, CategorizeReviewItem[]>();
    for (const item of review.items) {
      const key = item.categoryId && byId.has(item.categoryId) ? item.categoryId : "";
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return [...map.entries()].sort(([left, a], [right, b]) =>
      !left
        ? 1
        : !right
          ? -1
          : b.length - a.length || (byId.get(left)?.name ?? "").localeCompare(byId.get(right)?.name ?? ""),
    );
  }, [review.items, byId]);

  if (review.items.length === 0) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="text-sm text-muted">{t("empty")}</p>
        <button type="button" className={btn} onClick={onCancel}>
          {tc("actions.close")}
        </button>
      </div>
    );
  }

  const ready = review.items.filter((item) => picks[itemKey(item)]);
  const high = ready.filter((item) => item.level === "high" && picks[itemKey(item)] === item.categoryId);
  const count = ready.filter((item) => selected.has(itemKey(item))).length;
  const suggested = review.items.filter((item) => item.categoryId).length;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] leading-relaxed text-muted">
        {t("summary", { suggested, total: review.items.length })}
        {review.more > 0 && <> {t("more", { count: review.more })}</>}
      </p>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("selectionAria")}>
        <button
          type="button"
          className={`${btn} !h-8 !px-3 !text-xs`}
          onClick={() => onSelect(new Set(ready.map(itemKey)))}
          disabled={applying}
        >
          <Icon name="check" size={14} />
          {t("acceptAll", { count: ready.length })}
        </button>
        <button
          type="button"
          className={`${btn} !h-8 !px-3 !text-xs`}
          onClick={() => onSelect(new Set(high.map(itemKey)))}
          disabled={applying}
        >
          {t("acceptHigh", { count: high.length })}
        </button>
        <button
          type="button"
          className={`${btn} !h-8 !px-3 !text-xs`}
          onClick={() => onSelect(new Set())}
          disabled={applying}
        >
          {t("clear")}
        </button>
      </div>

      <div className="-mx-1 flex flex-col gap-4">
        {groups.map(([categoryId, items]) => {
          const category = byId.get(categoryId);
          return (
            <section key={categoryId || "none"} aria-label={category?.name ?? t("noSuggestion")}>
              <h3 className="mb-1.5 flex items-center gap-2 px-1 text-[12.5px] font-semibold text-muted">
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-full"
                  style={{ background: category ? hueColor(category.hue) : "var(--border-strong)" }}
                />
                <span className="text-text">{category?.name ?? t("noSuggestion")}</span>
                <span className="text-faint">{items.length}</span>
              </h3>
              <ul className="flex flex-col gap-1">
                {items.map((item) => (
                  <ReviewRow
                    key={itemKey(item)}
                    item={item}
                    categories={categories}
                    pick={picks[itemKey(item)] ?? ""}
                    checked={selected.has(itemKey(item)) && Boolean(picks[itemKey(item)])}
                    disabled={applying}
                    onPick={(value) => onPick(item, value)}
                    onToggle={() => onToggle(item)}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="text-[13px] font-semibold text-neg">
          {error}
        </p>
      )}
      <div className="sticky -bottom-5 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-surface px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:-bottom-7 sm:-mx-7 sm:-mb-7 sm:px-7 sm:pb-5">
        <span className="mr-auto text-xs text-muted" aria-live="polite">
          {t("selected", { count, total: ready.length })}
        </span>
        <button type="button" className={btn} onClick={onCancel} disabled={applying}>
          {tc("actions.cancel")}
        </button>
        <button type="button" className={btnBrand} onClick={onApply} disabled={applying || count === 0}>
          {applying ? t("applying") : t("apply", { count })}
        </button>
      </div>
    </div>
  );
}

function ReviewRow({
  item,
  categories,
  pick,
  checked,
  disabled,
  onPick,
  onToggle,
}: {
  item: CategorizeReviewItem;
  categories: CategoryOption[];
  pick: string;
  checked: boolean;
  disabled: boolean;
  onPick: (categoryId: string) => void;
  onToggle: () => void;
}) {
  const t = useTranslations("ai.categorize.modal");
  const locale = useLocale();
  const kind = item.amount < 0 ? "DESPESA" : "RECEITA";
  const options = [
    ...(pick ? [] : [{ value: "", label: t("choose") }]),
    ...categories.filter((category) => category.kind === kind).map(({ id, name }) => ({ value: id, label: name })),
  ];
  const date = new Date(`${item.date}T12:00:00`).toLocaleDateString(locale, { day: "2-digit", month: "short" });
  const checkboxId = `ai-cat-${item.source}-${item.id}`;
  return (
    <li
      className={`grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-field px-2 py-2 transition-colors sm:grid-cols-[auto_minmax(0,1fr)_auto_11rem] ${checked ? "bg-surface-2" : "hover:bg-surface-2/60"}`}
    >
      <span className="relative flex size-4.5 shrink-0">
        <input
          id={checkboxId}
          type="checkbox"
          className="peer size-4.5 cursor-pointer appearance-none rounded-[6px] border-[1.5px] border-border-strong bg-surface transition-colors checked:border-accent checked:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default disabled:opacity-50"
          checked={checked}
          disabled={disabled || !pick}
          onChange={onToggle}
        />
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="pointer-events-none absolute inset-0 m-auto hidden size-3 text-accent-text peer-checked:block"
        >
          <path
            d="M3.5 8.5l3 3 6-7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <label htmlFor={checkboxId} className="min-w-0 cursor-pointer">
        <span className="block truncate text-[13.5px] font-semibold text-text">{item.description}</span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11.5px] text-faint">
          <span className="whitespace-nowrap">{date}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{item.source === "card" ? t("card", { name: item.where }) : item.where}</span>
        </span>
      </label>
      <div className="col-start-2 flex items-center gap-2 sm:col-start-auto sm:justify-end">
        <Money value={item.amount} size={13.5} weight={600} color={item.amount > 0 ? "var(--pos)" : "var(--text)"} />
        <ConfidenceBadge level={pick && pick === item.categoryId ? item.level : null} />
      </div>
      <div className="col-start-2 min-w-0 sm:col-start-auto">
        <Select
          value={pick}
          options={options}
          onChange={onPick}
          label={t("categoryFor", { description: item.description })}
          className="h-8.5! w-full text-[12.5px]!"
        />
      </div>
    </li>
  );
}

function DoneStep({
  phase,
  categories,
  rules,
  onCreateRule,
  onNext,
  onClose,
  busy,
}: {
  phase: Extract<Phase, { step: "done" }>;
  categories: CategoryOption[];
  rules: Record<string, RuleState>;
  onCreateRule: (offer: RuleOffer) => void;
  onNext: () => void;
  onClose: () => void;
  busy: boolean;
}) {
  const t = useTranslations("ai.categorize.done");
  const names = new Map(categories.map((category) => [category.id, category]));
  return (
    <div className="flex flex-col gap-5">
      <div role="status" className="flex items-start gap-3 rounded-field bg-pos-soft px-4 py-3 text-pos">
        <Icon name="check" size={18} />
        <div className="text-sm">
          <p className="font-semibold">{t("applied", { count: phase.applied })}</p>
          {phase.skipped > 0 && (
            <p className="mt-0.5 text-[12.5px] text-muted">{t("skipped", { count: phase.skipped })}</p>
          )}
        </div>
      </div>

      {phase.offers.length > 0 && (
        <section aria-labelledby="ai-cat-rules" className="flex flex-col gap-2">
          <div>
            <h3 id="ai-cat-rules" className="text-[15px] font-semibold text-text">
              {t("rulesTitle")}
            </h3>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{t("rulesBody")}</p>
          </div>
          <ul className="flex flex-col gap-1.5">
            {phase.offers.map((offer) => {
              const key = `${offer.scope}|${offer.operator}|${offer.pattern}`;
              const state = rules[key] ?? "idle";
              const category = names.get(offer.categoryId);
              return (
                <li
                  key={key}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-field border border-border px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate text-[13px] font-semibold text-text">
                      {t(offer.operator === "exact" ? "ruleExact" : "ruleContains", { pattern: offer.pattern })}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted">
                      <span
                        aria-hidden="true"
                        className="size-2 rounded-full"
                        style={{ background: category ? hueColor(category.hue) : "var(--border-strong)" }}
                      />
                      <span>{category?.name}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t(offer.scope === "card" ? "scopeCard" : "scopeBank")}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t("matched", { count: offer.count })}</span>
                    </p>
                    {typeof state === "object" && (
                      <p role="alert" className="mt-1 text-[12px] font-semibold text-neg">
                        {state.error}
                      </p>
                    )}
                  </div>
                  {state === "saved" ? (
                    <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-pos">
                      <Icon name="check" size={14} />
                      {t("ruleSaved")}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={`${btn} !h-8 !px-3 !text-xs`}
                      onClick={() => onCreateRule(offer)}
                      disabled={state === "saving"}
                    >
                      {state === "saving" ? t("ruleSaving") : t("ruleCreate")}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <Link
            href="/import-rules"
            prefetch={false}
            className="self-start text-[12.5px] font-semibold text-accent hover:underline"
          >
            {t("manageRules")}
          </Link>
        </section>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {phase.remaining > 0 && (
          <button type="button" className={btn} onClick={onNext} disabled={busy}>
            <Icon name="sparkle" size={15} />
            {t("next", { count: phase.remaining })}
          </button>
        )}
        <button type="button" className={btnBrand} onClick={onClose} disabled={busy}>
          {t("finish")}
        </button>
      </div>
    </div>
  );
}
