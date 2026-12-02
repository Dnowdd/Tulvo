"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useTheme } from "@/components/theme/ThemeProvider";
import { usePathname, useRouter } from "next/navigation";
import { useToast } from "@/components/ui/ToastProvider";
import type { CardOption, CofrinhoOption } from "@/lib/statement-options";
import { CategoriesModal } from "@/components/categorias/CategoriesModal";
import { TransactionModal, type EditableEntry } from "@/components/extrato/TransactionModal";
import { AddBtn } from "@/components/ui/AddBtn";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { deleteTransaction, loadStatementPage } from "@/lib/actions/transactions";
import { hueColor } from "@/lib/colors";
import type {
  AccountOption,
  CategoryOption,
  StatementEntryDTO,
  StatementFilters,
  StatementStats,
} from "@/lib/transactions";
import { btn, card, page, searchInput } from "@/lib/ui";

const StatementImport = dynamic(() =>
  import("@/components/extrato/import/StatementImport").then((module) => module.StatementImport),
);

type TypeFilter = "tudo" | "entradas" | "saidas";

const typeOptions = [
  { value: "tudo", label: "Todos" },
  { value: "entradas", label: "Entradas" },
  { value: "saidas", label: "Saídas" },
] as const;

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
  openImport?: boolean;
  cards?: CardOption[];
  cofrinhos?: CofrinhoOption[];
  filters: StatementFilters;
}

type FormState = { mode: "new"; date?: string } | { mode: "edit" | "duplicate"; entry: EditableEntry };

function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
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
  };
}

export function ExtratoView({ openImport = false, ...props }: ExtratoViewProps) {
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(openImport);
  const router = useRouter();
  function closeImport() {
    setImportOpen(false);
    if (openImport) {
      const url = new URL(window.location.href);
      url.searchParams.delete("importar");
      router.replace(url.pathname + url.search, { scroll: false });
    }
  }
  const snapshot = JSON.stringify(props);
  return (
    <>
      <StatementContent
        key={snapshot}
        {...props}
        onImport={() => setImportOpen(true)}
        onManageCategories={() => setCatModalOpen(true)}
      />
      {importOpen && (
        <StatementImport
          accounts={props.accounts}
          categories={props.categories}
          initialAccountId={props.filters.accountId}
          onClose={closeImport}
        />
      )}
      {catModalOpen && <CategoriesModal categories={props.categories} onClose={() => setCatModalOpen(false)} />}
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
  filters,
  onManageCategories,
  onImport,
}: ExtratoViewProps & { onManageCategories: () => void; onImport: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { mode: themeMode } = useTheme();
  const pathname = usePathname();
  const [q, setQ] = useState(filters.q ?? "");
  const [form, setForm] = useState<FormState | null>(null);
  const [deleting, setDeleting] = useState<StatementEntryDTO | null>(null);
  const [extra, setExtra] = useState<StatementEntryDTO[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exhausted, setExhausted] = useState(false);
  const [filtering, startTransition] = useTransition();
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
        setLoadError(err instanceof Error ? err.message : "Não foi possível carregar mais lançamentos.");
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
    q || filters.categoryId || filters.accountId || filters.type || filters.month || includeCards,
  );
  const activeChips: { key: string; label: string; onRemove: () => void }[] = [];
  if (q) activeChips.push({ key: "search", label: `Busca: ${q}`, onRemove: () => setQ("") });
  if (filters.month)
    activeChips.push({
      key: "month",
      label: monthLabel(filters.month),
      onRemove: () => applyFilters({ month: undefined }),
    });
  if (filters.categoryId)
    activeChips.push({
      key: "category",
      label: categories.find((c) => c.id === filters.categoryId)?.name ?? "Categoria selecionada",
      onRemove: () => applyFilters({ categoryId: undefined }),
    });
  if (filters.accountId)
    activeChips.push({
      key: "account",
      label: accounts.find((a) => a.id === filters.accountId)?.name ?? "Conta selecionada",
      onRemove: () => applyFilters({ accountId: undefined }),
    });
  if (filters.type)
    activeChips.push({
      key: "type",
      label: filters.type === "entradas" ? "Entradas" : "Saídas",
      onRemove: () => applyFilters({ type: undefined }),
    });
  if (includeCards)
    activeChips.push({ key: "cards", label: "Com cartão de crédito", onRemove: () => applyFilters({}, false) });

  const clearAll = () => {
    setQ("");
    applyFilters({ categoryId: undefined, accountId: undefined, type: undefined, month: undefined, q: "" }, false);
  };

  return (
    <>
      <div className={`${page} max-sm:px-4`}>
        <PageHeader title="Extrato" sub="Todas as movimentações, em um só lugar.">
          <button
            data-import-trigger
            type="button"
            aria-haspopup="dialog"
            className={`${btn} focus-visible:ring-2 focus-visible:ring-accent`}
            onClick={onImport}
          >
            <Icon name="list" size={16} />
            Importar CSV
          </button>
          <AddBtn onClick={() => setForm({ mode: "new" })}>Novo lançamento</AddBtn>
        </PageHeader>

        <section className={`${card} gap-0 overflow-hidden !p-0`} aria-label="Lançamentos e filtros">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
            <div
              className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1"
              title="Variação nas contas conforme os filtros. Compras no cartão ficam à parte."
            >
              <span className="text-xs font-medium text-muted">Variação nas contas</span>
              <Money value={stats.net} size={18} weight={650} color={stats.net > 0 ? "var(--pos)" : "var(--text)"} />
              <span className="text-[11px] text-faint">
                {stats.count} {stats.count === 1 ? "movimentação" : "movimentações"}
              </span>
            </div>
            <button className={`${btn} !h-8 !px-2.5 !text-xs`} onClick={onManageCategories}>
              <Icon name="tag" size={14} />
              Categorias
            </button>
          </div>

          <div className="flex flex-col gap-2.5 border-b border-border px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex h-9 min-w-0 basis-full items-center gap-2.5 rounded-field border border-border bg-surface px-3 text-faint transition focus-within:border-accent focus-within:ring-2 focus-within:ring-accent-soft sm:max-w-96 sm:flex-1 sm:basis-auto">
                <Icon name="search" size={16} />
                <input
                  className={`${searchInput} min-w-0`}
                  aria-label="Buscar lançamentos"
                  placeholder="Buscar no extrato…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
                {q && (
                  <button
                    className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-text"
                    aria-label="Limpar busca"
                    onClick={() => setQ("")}
                  >
                    <Icon name="close" size={13} />
                  </button>
                )}
              </div>
              <Segmented
                value={(filters.type ?? "tudo") as TypeFilter}
                options={typeOptions}
                onChange={(value) => applyFilters({ type: value === "tudo" ? undefined : value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <div className="relative flex h-9 min-w-0 items-center rounded-lg border border-border bg-surface px-2.5 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent-soft sm:w-40">
                <input
                  id="statement-month"
                  aria-label="Período"
                  title="Filtrar por mês"
                  type="month"
                  style={{ colorScheme: themeMode }}
                  value={filters.month ?? ""}
                  onChange={(e) => applyFilters({ month: e.target.value || undefined })}
                  className={`peer w-full min-w-0 bg-transparent text-xs outline-none ${filters.month ? "text-text" : "text-transparent focus:text-text"}`}
                />
                {!filters.month && (
                  <span className="pointer-events-none absolute left-2.5 text-xs text-muted peer-focus:hidden">
                    Todo o período
                  </span>
                )}
              </div>
              <Select
                label="Categoria"
                icon="tag"
                className="!h-9 !rounded-lg !px-2.5 !pr-7 !text-xs sm:w-44"
                value={filters.categoryId ?? ""}
                options={[
                  { value: "", label: "Categorias" },
                  ...categories.map((c) => ({ value: c.id, label: c.name })),
                ]}
                onChange={(value) => applyFilters({ categoryId: value || undefined })}
              />
              <Select
                label="Conta"
                icon="wallet"
                showSublabel
                className="!h-9 !rounded-lg !px-2.5 !pr-7 !text-xs sm:w-44"
                value={filters.accountId ?? ""}
                options={[
                  { value: "", label: "Todas as contas" },
                  ...accounts.map((a) => ({ value: a.id, label: a.name, sublabel: a.bank })),
                ]}
                onChange={(value) => applyFilters({ accountId: value || undefined })}
              />
              <button
                className={`inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border px-2.5 text-xs font-medium transition outline-none focus-visible:ring-2 focus-visible:ring-accent ${includeCards ? "border-accent/30 bg-accent-soft text-accent-soft-text" : "border-border bg-surface text-muted hover:border-border-strong"}`}
                onClick={() => applyFilters({}, !includeCards)}
                aria-label="Incluir compras"
                aria-pressed={includeCards}
              >
                <Icon name="card" size={14} />
                Cartão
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
                    aria-label={`Remover filtro: ${chip.label}`}
                  >
                    <span className="max-w-52 truncate">{chip.label}</span>
                    <Icon name="close" size={11} />
                  </button>
                ))}
                <button
                  className="min-h-8 cursor-pointer rounded-md px-2 text-xs font-semibold text-accent-soft-text hover:bg-accent-soft"
                  onClick={clearAll}
                >
                  Limpar filtros
                </button>
              </div>
            )}
          </div>

          <div aria-busy={filtering} className="px-3 pb-2 sm:px-5">
            <div className="flex min-h-9 items-center justify-between gap-3 px-1 text-[11px] font-medium text-faint">
              <span>
                {filtering
                  ? "Atualizando lançamentos…"
                  : `${merged.length} ${merged.length === 1 ? "lançamento exibido" : "lançamentos exibidos"}`}
              </span>
              <span className="flex items-center gap-1.5">
                {filtering ? (
                  <span className="size-3 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                ) : (
                  <Icon name="calendar" size={12} />
                )}
                Mais recentes primeiro
              </span>
            </div>

            {groups.length === 0 && (
              <div className="flex flex-col items-center gap-3 px-3 py-14 text-center">
                <span className="flex size-13 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-text">
                  <Icon name={hasFilters ? "search" : "list"} size={23} />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-text">
                    {hasFilters ? "Nenhum lançamento encontrado" : "Seu extrato começa aqui"}
                  </h2>
                  <p className="mt-1.5 max-w-80 text-[13px] leading-relaxed text-muted">
                    {hasFilters
                      ? "Ajuste os filtros ou tente outra busca para encontrar suas movimentações."
                      : "Registre receitas, despesas e transferências para acompanhar suas contas."}
                  </p>
                </div>
                <button className={`${btn} mt-1`} onClick={hasFilters ? clearAll : () => setForm({ mode: "new" })}>
                  {hasFilters ? "Limpar filtros" : "Adicionar primeiro lançamento"}
                </button>
              </div>
            )}

            {groups.map((group) => {
              const dayTotal = group.items.reduce(
                (sum, entry) => sum + (entry.source === "card" ? 0 : entry.amount),
                0,
              );
              return (
                <section key={group.date} aria-label={`Lançamentos de ${group.date}`} className="mb-2">
                  <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-1 py-1">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <span className="text-xs font-semibold text-muted">
                        {group.day} <span className="text-[11px] font-medium text-faint">{group.date.slice(0, 4)}</span>
                      </span>
                      <span className="hidden text-[11px] text-faint min-[440px]:inline">{group.weekday}</span>
                    </div>
                    <div className="ml-auto flex items-center gap-2.5">
                      <span className="hidden text-[11px] text-faint sm:inline">Nas contas</span>
                      <Money
                        value={dayTotal}
                        size={12}
                        weight={600}
                        color={dayTotal > 0 ? "var(--pos)" : "var(--muted)"}
                      />
                      <button
                        className="flex size-7 cursor-pointer items-center justify-center rounded-md text-faint transition hover:bg-accent-soft hover:text-accent focus-visible:ring-2 focus-visible:ring-accent"
                        onClick={() => setForm({ mode: "new", date: group.date })}
                        aria-label={`Adicionar lançamento em ${group.date}`}
                        title="Adicionar nesta data"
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
                      (entry.isTransfer ? "Transferência" : savingsMovement ? "Cofrinho" : "Sem categoria");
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
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 border-b border-border/60 px-1 py-2 last:border-b-0 md:grid-cols-[minmax(0,1fr)_115px_108px] xl:grid-cols-[minmax(0,1fr)_140px_135px_115px_108px]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className={`flex size-7 shrink-0 items-center justify-center rounded-lg ${iconColor}`}>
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
                                  ? "Compra no cartão"
                                  : entry.isTransfer
                                    ? "Entre contas"
                                    : "Movimentação do cofrinho"}
                              </span>
                            )}
                            {entry.notes && (
                              <details className="mt-1">
                                <summary className="w-fit cursor-pointer rounded px-1 py-1.5 text-sm font-semibold text-accent-soft-text hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent">
                                  Observações<span className="sr-only"> de {entry.description}</span>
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
                          {isCard || savingsMovement ? (
                            <Link
                              className={actionButton}
                              href={isCard ? "/cartoes" : "/cofrinhos"}
                              prefetch={false}
                              title={isCard ? "Gerenciar no cartão" : "Gerenciar no cofrinho"}
                              aria-label={`${isCard ? "Ver no cartão" : "Ver no cofrinho"}: ${entry.description}`}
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
                                    title="Editar lançamento"
                                    aria-label={`Editar: ${entry.description}`}
                                  >
                                    <Icon name="edit" size={15} />
                                  </button>
                                  <button
                                    className={actionButton}
                                    onClick={() => setForm({ mode: "duplicate", entry: editableEntry(entry) })}
                                    title="Duplicar lançamento"
                                    aria-label={`Duplicar: ${entry.description}`}
                                  >
                                    <Icon name="copy" size={15} />
                                  </button>
                                </>
                              )}
                              <button
                                className={`${actionButton} hover:!bg-neg-soft hover:!text-neg`}
                                onClick={() => setDeleting(entry)}
                                title={entry.isTransfer ? "Excluir transferência" : "Excluir lançamento"}
                                aria-label={`Excluir: ${entry.description}`}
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
                  {loadingMore ? "Carregando…" : loadError ? "Tentar novamente" : "Carregar mais lançamentos"}
                </button>
                <span className="text-[11px] text-faint">
                  {txList.length} de {total} movimentações nas contas
                </span>
              </div>
            )}
          </div>
        </section>
      </div>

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
      {deleting && (
        <ConfirmDialog
          title={deleting.isTransfer ? "Excluir transferência?" : "Excluir lançamento?"}
          description={
            <>
              <p className="font-medium text-text">{deleting.description}</p>
              <p className="mt-2">
                {deleting.isTransfer
                  ? "Os dois registros da transferência serão removidos e os saldos das duas contas serão revertidos."
                  : "O lançamento será removido e seu efeito no saldo da conta será revertido."}{" "}
              </p>
            </>
          }
          confirmLabel={deleting.isTransfer ? "Excluir transferência" : "Excluir lançamento"}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteTransaction(deleting.id);
            resetPagination();
            toast(deleting.isTransfer ? "Transferência excluída." : "Lançamento excluído.");
            router.refresh();
          }}
        />
      )}
    </>
  );
}
