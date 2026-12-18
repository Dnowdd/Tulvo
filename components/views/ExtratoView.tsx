"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useToast } from "@/components/ui/ToastProvider";
import type { CardOption, CofrinhoOption } from "@/lib/statement-options";
import { CategoriesModal } from "@/components/categorias/CategoriesModal";
import { AiCategorizeBanner, AiCategorizeModal } from "@/components/extrato/AiCategorize";
import { StatementOriginDialog } from "@/components/extrato/StatementOriginDialog";
import { TransactionModal, type EditableEntry } from "@/components/extrato/TransactionModal";
import { StatementImport } from "@/components/extrato/import/StatementImport";
import { MerchantLogo } from "@/components/merchants/MerchantLogo";
import { EntryTagsModal } from "@/components/tags/EntryTagsModal";
import { TagChipList } from "@/components/tags/TagChip";
import { TagsModal } from "@/components/tags/TagsModal";
import { AddBtn } from "@/components/ui/AddBtn";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MonthPicker } from "@/components/ui/DatePicker";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { deleteTransaction, loadStatementPage } from "@/lib/actions/transactions";
import { hueColor } from "@/lib/colors";
import type { TagOption } from "@/lib/tags";
import type {
  AccountOption,
  CategoryOption,
  StatementEntryDTO,
  StatementFilters,
  StatementStats,
} from "@/lib/transactions";
import { btn, card, page, searchInput } from "@/lib/ui";
import type { PluggyMode } from "@/lib/pluggy/config";

type TypeFilter = "tudo" | "entradas" | "saidas";

const actionButton =
  "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[9px] text-muted outline-none transition hover:bg-surface-2 hover:text-text focus-visible:ring-2 focus-visible:ring-accent";

interface DayGroup {
  date: string;
  day: string;
  weekday: string;
  items: StatementEntryDTO[];
}

interface ExtratoViewProps {
  entries: StatementEntryDTO[];
  cardEntries: StatementEntryDTO[];
  stats: StatementStats;
  total: number;
  includeCards: boolean;
  categories: CategoryOption[];
  accounts: (AccountOption & { balance: number })[];
  initialPluggyAccountId?: string;
  initialPluggyFrom?: string;
  pluggyReviewLinkId?: string;
  cards?: CardOption[];
  cofrinhos?: CofrinhoOption[];
  tags: TagOption[];
  filters: StatementFilters;
  ai?: boolean;
  uncategorized?: number;
  pluggy?: PluggyMode;
}

type FormState = { mode: "new"; date?: string } | { mode: "edit" | "duplicate"; entry: EditableEntry };

function monthLabel(month: string, locale: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1).toLocaleDateString(locale, { month: "long", year: "numeric" });
}

function editableEntry(entry: StatementEntryDTO): EditableEntry {
  return {
    id: entry.id,
    kind: entry.kind as "ENTRADA" | "SAIDA",
    description: entry.description,
    notes: entry.notes,
    amount: Math.abs(entry.amount),
    date: entry.date,
    accountId: entry.accountId,
    categoryId: entry.categoryId,
    merchant: entry.merchant,
    tags: entry.tags,
  };
}

export function ExtratoView({
  initialPluggyAccountId,
  initialPluggyFrom,
  pluggyReviewLinkId,
  ...props
}: ExtratoViewProps) {
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [tagsModalOpen, setTagsModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [categorizeOpen, setCategorizeOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const searchParams = useSearchParams();
  const source = searchParams.get("source");
  const linkedCsv = source === "csv" && searchParams.get("importar") === "1";
  const reviewLinkId = !linkedCsv && searchParams.has("pluggyReview") ? pluggyReviewLinkId : undefined;
  const linkedImport = searchParams.get("importar") === "1" || Boolean(reviewLinkId);
  const linkedPluggy = Boolean(reviewLinkId) || (linkedImport && source === "pluggy");
  const initialSource = linkedCsv ? "csv" : linkedPluggy ? "pluggy" : undefined;
  function closeImport() {
    setImportOpen(false);
    if (linkedImport) {
      const url = new URL(window.location.href);
      url.searchParams.delete("importar");
      if (initialSource) {
        url.searchParams.delete("source");
        url.searchParams.delete("pluggyAccount");
        url.searchParams.delete("pluggyReview");
        url.searchParams.delete("desde");
      }
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  }
  const snapshot = JSON.stringify(props);
  return (
    <>
      <StatementContent
        key={snapshot}
        {...props}
        onImport={() => setImportOpen(true)}
        onCategorize={() => setCategorizeOpen(true)}
        onManageCategories={() => setCatModalOpen(true)}
        onManageTags={() => setTagsModalOpen(true)}
        mobileFiltersOpen={mobileFiltersOpen}
        onToggleMobileFilters={() => setMobileFiltersOpen((open) => !open)}
      />
      {categorizeOpen && <AiCategorizeModal categories={props.categories} onClose={() => setCategorizeOpen(false)} />}
      {(importOpen || linkedImport) && (
        <StatementImport
          key={reviewLinkId ?? `${initialSource ?? "standalone"}:${linkedPluggy ? (initialPluggyAccountId ?? "") : ""}`}
          accounts={props.accounts}
          categories={props.categories}
          initialAccountId={props.filters.accountId}
          initialSource={initialSource}
          initialPluggyAccountId={linkedPluggy ? initialPluggyAccountId : undefined}
          initialPluggyFrom={linkedPluggy ? initialPluggyFrom : undefined}
          pluggyReviewLinkId={reviewLinkId}
          ai={props.ai}
          pluggy={props.pluggy}
          onClose={closeImport}
        />
      )}
      {catModalOpen && <CategoriesModal categories={props.categories} onClose={() => setCatModalOpen(false)} />}
      {tagsModalOpen && <TagsModal tags={props.tags} onClose={() => setTagsModalOpen(false)} />}
    </>
  );
}

function StatementContent({
  entries,
  cardEntries,
  stats,
  total,
  includeCards,
  categories,
  accounts,
  cards,
  cofrinhos,
  tags,
  filters,
  ai,
  uncategorized = 0,
  onManageCategories,
  onManageTags,
  onImport,
  onCategorize,
  mobileFiltersOpen,
  onToggleMobileFilters,
}: ExtratoViewProps & {
  onManageCategories: () => void;
  onManageTags: () => void;
  onImport: () => void;
  onCategorize: () => void;
  mobileFiltersOpen: boolean;
  onToggleMobileFilters: () => void;
}) {
  const t = useTranslations("extrato");
  const tTags = useTranslations("tags");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();
  const pathname = usePathname();
  const [q, setQ] = useState(filters.q ?? "");
  const [form, setForm] = useState<FormState | null>(null);
  const [deleting, setDeleting] = useState<StatementEntryDTO | null>(null);
  const [originEntry, setOriginEntry] = useState<StatementEntryDTO | null>(null);
  const [tagging, setTagging] = useState<StatementEntryDTO | null>(null);
  const [extra, setExtra] = useState<StatementEntryDTO[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exhausted, setExhausted] = useState(false);
  const [filtering, startTransition] = useTransition();
  const typeOptions = [
    { value: "tudo", label: t("filters.type.all") },
    { value: "entradas", label: t("filters.type.income") },
    { value: "saidas", label: t("filters.type.expense") },
  ] as const;
  const loadRequest = useRef<object | null>(null);
  const active = useRef(true);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const applyFilters = useCallback(
    (next: Partial<StatementFilters>, cards = includeCards) => {
      const merged = { ...filters, q, ...next };
      const params = new URLSearchParams();
      if (merged.q) params.set("q", merged.q);
      if (merged.categoryId) params.set("categoria", merged.categoryId);
      if (merged.tagId) params.set("tag", merged.tagId);
      if (merged.accountId) params.set("conta", merged.accountId);
      if (merged.type) params.set("tipo", merged.type);
      if (merged.month) params.set("mes", merged.month);
      if (cards) params.set("cartao", "1");
      startTransition(() => router.replace(params.size ? `${pathname}?${params}` : pathname, { scroll: false }));
    },
    [filters, q, includeCards, pathname, router],
  );

  useEffect(() => {
    if (q === (filters.q ?? "")) return;
    const handle = setTimeout(() => applyFilters({ q }), 350);
    return () => clearTimeout(handle);
  }, [q, filters.q, applyFilters]);

  const handleLoadMore = async () => {
    if (loadRequest.current || filtering) return;
    const request = {};
    loadRequest.current = request;
    setLoadingMore(true);
    setLoadError(null);
    try {
      const next = await loadStatementPage(filters, entries.length + extra.length);
      if (!active.current || loadRequest.current !== request) return;
      const existing = new Set([...entries, ...extra].map((entry) => entry.id));
      const unique = next.filter((entry) => !existing.has(entry.id));
      setExtra((prev) => [...prev, ...unique]);
      if (!unique.length) setExhausted(true);
    } catch (err) {
      if (active.current && loadRequest.current === request)
        setLoadError(err instanceof Error ? err.message : t("pagination.loadError"));
    } finally {
      if (loadRequest.current === request) {
        loadRequest.current = null;
        if (active.current) setLoadingMore(false);
      }
    }
  };

  const resetPagination = () => {
    loadRequest.current = null;
    setExtra([]);
    setLoadingMore(false);
    setLoadError(null);
    setExhausted(false);
  };

  const txList = [...entries, ...extra];
  const merged = (includeCards ? [...txList, ...cardEntries] : txList).sort((a, b) => b.date.localeCompare(a.date));
  const groups: DayGroup[] = [];
  merged.forEach((entry) => {
    const last = groups[groups.length - 1];
    if (last && last.date === entry.date) last.items.push(entry);
    else groups.push({ date: entry.date, day: entry.dayLabel, weekday: entry.weekday, items: [entry] });
  });
  const hasMore = !exhausted && txList.length < total;
  const hasFilters = Boolean(
    q || filters.categoryId || filters.tagId || filters.accountId || filters.type || filters.month || includeCards,
  );
  const activeChips: { key: string; label: string; onRemove: () => void }[] = [];
  if (q) activeChips.push({ key: "search", label: t("chips.search", { query: q }), onRemove: () => setQ("") });
  if (filters.month)
    activeChips.push({
      key: "month",
      label: monthLabel(filters.month, locale),
      onRemove: () => applyFilters({ month: undefined }),
    });
  if (filters.categoryId)
    activeChips.push({
      key: "category",
      label: categories.find((c) => c.id === filters.categoryId)?.name ?? t("chips.categoryFallback"),
      onRemove: () => applyFilters({ categoryId: undefined }),
    });
  if (filters.tagId)
    activeChips.push({
      key: "tag",
      label: `#${tags.find((tag) => tag.id === filters.tagId)?.name ?? tTags("filter.fallback")}`,
      onRemove: () => applyFilters({ tagId: undefined }),
    });
  if (filters.accountId)
    activeChips.push({
      key: "account",
      label: accounts.find((a) => a.id === filters.accountId)?.name ?? t("chips.accountFallback"),
      onRemove: () => applyFilters({ accountId: undefined }),
    });
  if (filters.type)
    activeChips.push({
      key: "type",
      label: filters.type === "entradas" ? t("filters.type.income") : t("filters.type.expense"),
      onRemove: () => applyFilters({ type: undefined }),
    });
  if (includeCards)
    activeChips.push({ key: "cards", label: t("chips.cards"), onRemove: () => applyFilters({}, false) });
  const secondaryFiltersCount = activeChips.filter((chip) => chip.key !== "search" && chip.key !== "type").length;

  const clearAll = () => {
    setQ("");
    applyFilters(
      { categoryId: undefined, tagId: undefined, accountId: undefined, type: undefined, month: undefined, q: "" },
      false,
    );
  };

  return (
    <>
      <div className={`${page} max-sm:px-4`}>
        <PageHeader title={t("header.title")} sub={t("header.sub")}>
          <button
            data-import-trigger
            type="button"
            aria-haspopup="dialog"
            className={`${btn} focus-visible:ring-2 focus-visible:ring-accent`}
            onClick={onImport}
          >
            <Icon name="list" size={16} />
            {t("header.import")}
          </button>
          <AddBtn onClick={() => setForm({ mode: "new" })}>{t("header.newEntry")}</AddBtn>
        </PageHeader>

        <AiCategorizeBanner count={uncategorized} ai={Boolean(ai)} onOpen={onCategorize} />

        <section className={`${card} gap-0 overflow-hidden !p-0`} aria-label={t("list.ariaLabel")}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1" title={t("summary.hint")}>
              <span className="text-xs font-medium text-muted">{t("summary.title")}</span>
              <Money value={stats.net} size={18} weight={650} color={stats.net > 0 ? "var(--pos)" : "var(--text)"} />
              <span className="text-[11px] text-faint">{t("summary.count", { count: stats.count })}</span>
            </div>
            <div className="flex items-center gap-2">
              <button className={`${btn} !h-8 !px-2.5 !text-xs`} onClick={onManageCategories}>
                <Icon name="tag" size={14} />
                {t("summary.categories")}
              </button>
              <button className={`${btn} !h-8 !px-2.5 !text-xs`} onClick={onManageTags}>
                <span aria-hidden="true" className="text-[13px] leading-none font-bold text-muted">
                  #
                </span>
                {tTags("filter.manage")}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 border-b border-border px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2.5">
              <div className="flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-field border border-border bg-surface px-3 text-faint transition focus-within:border-accent focus-within:ring-2 focus-within:ring-accent-soft sm:max-w-96">
                <Icon name="search" size={16} />
                <input
                  className={`${searchInput} min-w-0`}
                  aria-label={t("filters.searchLabel")}
                  placeholder={t("filters.searchPlaceholder")}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
                {q && (
                  <button
                    className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-text"
                    aria-label={t("filters.clearSearch")}
                    onClick={() => setQ("")}
                  >
                    <Icon name="close" size={13} />
                  </button>
                )}
              </div>
              <button
                type="button"
                className={`${btn} !h-9 !px-2.5 !text-xs sm:hidden`}
                aria-expanded={mobileFiltersOpen}
                aria-controls="statement-secondary-filters"
                onClick={onToggleMobileFilters}
              >
                <Icon name="filter" size={14} />
                {t("filters.more")}
                {secondaryFiltersCount > 0 && (
                  <span className="grid size-5 place-items-center rounded-full bg-accent-soft text-[11px] text-accent-soft-text">
                    {secondaryFiltersCount}
                  </span>
                )}
              </button>
              <div className="flex w-full sm:w-auto">
                <Segmented
                  value={(filters.type ?? "tudo") as TypeFilter}
                  options={typeOptions}
                  onChange={(value) => applyFilters({ type: value === "tudo" ? undefined : value })}
                />
              </div>
            </div>
            <div
              id="statement-secondary-filters"
              className={`${mobileFiltersOpen ? "grid" : "hidden"} grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center`}
            >
              <MonthPicker
                id="statement-month"
                ariaLabel={t("filters.period")}
                placeholder={t("filters.allPeriod")}
                value={filters.month ?? ""}
                onChange={(month) => applyFilters({ month: month || undefined })}
                clearable
              />
              <Select
                label={t("filters.category")}
                icon="tag"
                className="!h-9 !rounded-lg !px-2.5 !pr-7 !text-xs sm:w-44"
                value={filters.categoryId ?? ""}
                options={[
                  { value: "", label: t("filters.categories") },
                  ...categories.map((c) => ({ value: c.id, label: c.name })),
                ]}
                onChange={(value) => applyFilters({ categoryId: value || undefined })}
              />
              {(tags.length > 0 || filters.tagId) && (
                <Select
                  label={tTags("filter.label")}
                  icon="tag"
                  className="!h-9 !rounded-lg !px-2.5 !pr-7 !text-xs sm:w-40"
                  value={filters.tagId ?? ""}
                  options={[
                    { value: "", label: tTags("filter.all") },
                    ...tags.map((tag) => ({ value: tag.id, label: `#${tag.name}` })),
                  ]}
                  onChange={(value) => applyFilters({ tagId: value || undefined })}
                />
              )}
              <Select
                label={t("filters.account")}
                icon="wallet"
                showSublabel
                className="!h-9 !rounded-lg !px-2.5 !pr-7 !text-xs sm:w-44"
                value={filters.accountId ?? ""}
                options={[
                  { value: "", label: t("filters.allAccounts") },
                  ...accounts.map((a) => ({ value: a.id, label: a.name, sublabel: a.bank })),
                ]}
                onChange={(value) => applyFilters({ accountId: value || undefined })}
              />
              <button
                className={`inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border px-2.5 text-xs font-medium transition outline-none focus-visible:ring-2 focus-visible:ring-accent ${includeCards ? "border-accent/30 bg-accent-soft text-accent-soft-text" : "border-border bg-surface text-muted hover:border-border-strong"}`}
                onClick={() => applyFilters({}, !includeCards)}
                aria-label={t("filters.includePurchases")}
                aria-pressed={includeCards}
              >
                <Icon name="card" size={14} />
                {t("filters.card")}
                <span
                  aria-hidden="true"
                  className={`flex h-4 w-7 shrink-0 items-center rounded-full px-0.5 transition ${includeCards ? "bg-accent" : "bg-border-strong"}`}
                >
                  <span
                    className={`size-3 rounded-full bg-surface transition-transform ${includeCards ? "translate-x-3" : ""}`}
                  />
                </span>
              </button>
            </div>
            {activeChips.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    className="inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface px-2.75 text-[11.5px] font-medium text-muted transition hover:border-border-strong hover:text-text"
                    onClick={chip.onRemove}
                    aria-label={t("chips.remove", { label: chip.label })}
                  >
                    <span className="max-w-52 truncate">{chip.label}</span>
                    <Icon name="close" size={11} />
                  </button>
                ))}
                <button
                  className="min-h-8 cursor-pointer rounded-md px-2 text-xs font-semibold text-accent-soft-text hover:bg-accent-soft"
                  onClick={clearAll}
                >
                  {t("chips.clear")}
                </button>
              </div>
            )}
          </div>

          <div aria-busy={filtering} className="px-3 pb-2 sm:px-5">
            <div className="flex min-h-9 items-center justify-between gap-3 px-1 text-[11px] font-medium text-faint">
              <span>{filtering ? t("list.updating") : t("list.shown", { count: merged.length })}</span>
              <span className="flex items-center gap-1.5">
                {filtering ? (
                  <span className="size-3 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                ) : (
                  <Icon name="calendar" size={12} />
                )}
                {t("list.newestFirst")}
              </span>
            </div>

            {groups.length === 0 && (
              <div className="flex flex-col items-center gap-3 px-3 py-14 text-center">
                <span className="flex size-13 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-text">
                  <Icon name={hasFilters ? "search" : "list"} size={23} />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-text">
                    {hasFilters ? t("empty.filtered.title") : t("empty.initial.title")}
                  </h2>
                  <p className="mt-1.5 max-w-80 text-[13px] leading-relaxed text-muted">
                    {hasFilters ? t("empty.filtered.description") : t("empty.initial.description")}
                  </p>
                </div>
                <button className={`${btn} mt-1`} onClick={hasFilters ? clearAll : () => setForm({ mode: "new" })}>
                  {hasFilters ? t("chips.clear") : t("empty.initial.action")}
                </button>
              </div>
            )}

            {groups.map((group) => {
              const dayTotal = group.items.reduce(
                (sum, entry) => sum + (entry.source === "card" ? 0 : entry.amount),
                0,
              );
              return (
                <section key={group.date} aria-label={t("day.ariaLabel", { date: group.date })} className="mb-2">
                  <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-1 py-1">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <span className="text-xs font-semibold text-muted">
                        {group.day} <span className="text-[11px] font-medium text-faint">{group.date.slice(0, 4)}</span>
                      </span>
                      <span className="hidden text-[11px] text-faint min-[440px]:inline">{group.weekday}</span>
                    </div>
                    <div className="ml-auto flex items-center gap-2.5">
                      <span className="hidden text-[11px] text-faint sm:inline">{t("day.inAccounts")}</span>
                      <Money
                        value={dayTotal}
                        size={12}
                        weight={600}
                        color={dayTotal > 0 ? "var(--pos)" : "var(--muted)"}
                      />
                      <button
                        className="flex size-7 cursor-pointer items-center justify-center rounded-md text-faint transition hover:bg-accent-soft hover:text-accent-fg focus-visible:ring-2 focus-visible:ring-accent"
                        onClick={() => setForm({ mode: "new", date: group.date })}
                        aria-label={t("day.addAria", { date: group.date })}
                        title={t("day.addTitle")}
                      >
                        <Icon name="plus" size={15} />
                      </button>
                    </div>
                  </div>
                  {group.items.map((entry) => {
                    const isCard = entry.source === "card";
                    const movement = entry.kind === "MOVIMENTACAO";
                    const editable =
                      !isCard && !entry.isTransfer && !movement && (entry.kind === "ENTRADA" || entry.kind === "SAIDA");
                    const savingsMovement = !isCard && movement && !entry.isTransfer;
                    const categoryName =
                      entry.categoryName ??
                      (entry.isTransfer
                        ? t("entry.transfer")
                        : savingsMovement
                          ? t("entry.cofrinho")
                          : t("entry.uncategorized"));
                    const iconColor = isCard
                      ? "text-faint bg-surface-2"
                      : movement
                        ? "text-accent-soft-text bg-accent-soft"
                        : entry.kind === "ENTRADA"
                          ? "text-pos bg-pos-soft"
                          : "text-neg bg-neg-soft";
                    return (
                      <div
                        key={`${entry.source}-${entry.id}`}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 border-b border-border/60 px-1 py-2 last:border-b-0 md:grid-cols-[minmax(0,1fr)_115px_136px] xl:grid-cols-[minmax(0,1fr)_140px_135px_115px_136px]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {entry.merchant ? (
                            <MerchantLogo merchant={entry.merchant} size={32} />
                          ) : (
                            <span
                              className={`flex size-8 shrink-0 items-center justify-center rounded-full ${iconColor}`}
                            >
                              <Icon
                                name={
                                  isCard
                                    ? "card"
                                    : savingsMovement
                                      ? "coin"
                                      : movement
                                        ? "transfer"
                                        : entry.kind === "ENTRADA"
                                          ? "arrow-down"
                                          : "arrow"
                                }
                                size={16}
                              />
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-semibold text-text" title={entry.description}>
                              {entry.description}
                            </div>
                            <div className="mt-1 truncate text-[11.5px] text-faint xl:hidden">
                              {categoryName} · {entry.accountName}
                            </div>
                            {(isCard || movement) && (
                              <span className="hidden text-[11px] text-faint xl:block">
                                {isCard
                                  ? t("entry.cardPurchase")
                                  : entry.isTransfer
                                    ? t("entry.betweenAccounts")
                                    : t("entry.cofrinhoMovement")}
                              </span>
                            )}
                            <TagChipList
                              tags={entry.tags}
                              onSelect={filters.tagId ? undefined : (tagId) => applyFilters({ tagId })}
                              selectLabel={(name) => t("tagFilterAria", { name })}
                            />
                            {entry.notes && (
                              <details className="mt-1">
                                <summary className="w-fit cursor-pointer rounded px-1 py-1.5 text-sm font-semibold text-accent-soft-text hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent">
                                  {t("entry.notes")}
                                  <span className="sr-only">
                                    {" "}
                                    {t("entry.notesOf", { description: entry.description })}
                                  </span>
                                </summary>
                                <p className="my-1 border-l-2 border-border-strong pl-2 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap text-text">
                                  {entry.notes}
                                </p>
                              </details>
                            )}
                          </div>
                        </div>
                        <div className="hidden min-w-0 items-center gap-2 xl:flex">
                          <span
                            className="size-1.75 shrink-0 rounded-full"
                            style={{
                              background: entry.categoryHue != null ? hueColor(entry.categoryHue) : "var(--faint)",
                            }}
                          />
                          <span className="truncate text-xs text-muted" title={categoryName}>
                            {categoryName}
                          </span>
                        </div>
                        <div className="hidden min-w-0 flex-col xl:flex">
                          <span className="truncate text-xs text-muted" title={entry.accountName}>
                            {entry.accountName}
                          </span>
                          {entry.accountBank && (
                            <span className="mt-0.5 truncate text-[11px] text-faint">{entry.accountBank}</span>
                          )}
                        </div>
                        <div className="text-right">
                          <Money
                            value={entry.amount}
                            size={13.5}
                            weight={650}
                            color={entry.amount > 0 ? "var(--pos)" : isCard ? "var(--muted)" : "var(--text)"}
                          />
                        </div>
                        <div className="col-span-2 flex items-center justify-end gap-0.5 md:col-span-1">
                          <button
                            type="button"
                            className={actionButton}
                            onClick={() => setOriginEntry(entry)}
                            aria-haspopup="dialog"
                            title={t("provenance.title")}
                            aria-label={t("provenance.openAria", { description: entry.description })}
                          >
                            <Icon name="help" size={15} />
                          </button>
                          {isCard && (
                            <button
                              type="button"
                              className={actionButton}
                              onClick={() => setTagging(entry)}
                              title={tTags("entry.edit")}
                              aria-label={tTags("entry.editAria", { description: entry.description })}
                            >
                              <Icon name="tag" size={14} />
                            </button>
                          )}
                          {isCard || savingsMovement ? (
                            <Link
                              className={actionButton}
                              href={isCard ? "/cartoes" : "/cofrinhos"}
                              prefetch={false}
                              title={isCard ? t("entry.manageCard") : t("entry.manageCofrinho")}
                              aria-label={t(isCard ? "entry.viewCard" : "entry.viewCofrinho", {
                                description: entry.description,
                              })}
                            >
                              <Icon name="external" size={14} />
                            </Link>
                          ) : (
                            <>
                              {editable && (
                                <>
                                  <button
                                    className={actionButton}
                                    onClick={() => setForm({ mode: "edit", entry: editableEntry(entry) })}
                                    title={t("entry.edit")}
                                    aria-label={t("entry.editAria", { description: entry.description })}
                                  >
                                    <Icon name="edit" size={15} />
                                  </button>
                                  <button
                                    className={actionButton}
                                    onClick={() => setForm({ mode: "duplicate", entry: editableEntry(entry) })}
                                    title={t("entry.duplicate")}
                                    aria-label={t("entry.duplicateAria", { description: entry.description })}
                                  >
                                    <Icon name="copy" size={15} />
                                  </button>
                                </>
                              )}
                              <button
                                className={`${actionButton} hover:!bg-neg-soft hover:!text-neg`}
                                onClick={() => setDeleting(entry)}
                                title={entry.isTransfer ? t("entry.deleteTransfer") : t("entry.delete")}
                                aria-label={t("entry.deleteAria", { description: entry.description })}
                              >
                                <Icon name="trash" size={15} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </section>
              );
            })}

            {loadError && (
              <div role="alert" className="mb-3 rounded-field bg-neg-soft p-3 text-[13px] text-neg">
                {loadError}
              </div>
            )}
            {hasMore && (
              <div className="flex flex-col items-center gap-2 border-t border-border py-4">
                <button
                  className={`${btn} disabled:cursor-wait disabled:opacity-60`}
                  onClick={handleLoadMore}
                  disabled={loadingMore || filtering}
                >
                  {loadingMore ? (
                    <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  ) : (
                    <Icon name="arrow-down" size={14} />
                  )}
                  {loadingMore ? tc("status.loading") : loadError ? t("pagination.retry") : t("pagination.loadMore")}
                </button>
                <span className="text-[11px] text-faint">
                  {t("pagination.progress", { loaded: txList.length, total })}
                </span>
              </div>
            )}
          </div>
        </section>
      </div>

      {originEntry && (
        <StatementOriginDialog
          key={`${originEntry.source}:${originEntry.id}`}
          id={originEntry.id}
          kind={originEntry.source === "card" ? "card" : "bank"}
          description={originEntry.description}
          onClose={() => setOriginEntry(null)}
        />
      )}
      {form && (
        <TransactionModal
          accounts={accounts}
          categories={categories}
          cards={cards}
          cofrinhos={cofrinhos}
          editing={form.mode === "edit" ? form.entry : undefined}
          duplicating={form.mode === "duplicate" ? form.entry : undefined}
          initialDate={form.mode === "new" ? form.date : undefined}
          initialAccountId={filters.accountId}
          tags={tags}
          ai={ai}
          onClose={() => setForm(null)}
          onSuccess={(_message, source) => {
            resetPagination();
            if (source === "card")
              applyFilters(
                { accountId: undefined, type: undefined, q: "", categoryId: undefined, month: undefined },
                true,
              );
          }}
        />
      )}
      {tagging && (
        <EntryTagsModal
          source={tagging.source}
          entryId={tagging.id}
          description={tagging.description}
          tags={tags}
          value={tagging.tags}
          onClose={() => setTagging(null)}
          onSaved={resetPagination}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={deleting.isTransfer ? t("delete.transfer.title") : t("delete.entry.title")}
          description={
            <>
              <p className="font-medium text-text">{deleting.description}</p>
              <p className="mt-2">
                {deleting.isTransfer ? t("delete.transfer.description") : t("delete.entry.description")}
              </p>
            </>
          }
          confirmLabel={deleting.isTransfer ? t("delete.transfer.confirm") : t("delete.entry.confirm")}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteTransaction(deleting.id);
            resetPagination();
            toast(deleting.isTransfer ? t("delete.transfer.toast") : t("delete.entry.toast"));
            router.refresh();
          }}
        />
      )}
    </>
  );
}
