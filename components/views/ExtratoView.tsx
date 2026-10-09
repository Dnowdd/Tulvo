"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CategoriesModal } from "@/components/categorias/CategoriesModal";
import { TransactionModal, type EditableEntry } from "@/components/extrato/TransactionModal";
import { AddBtn } from "@/components/ui/AddBtn";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Stat } from "@/components/ui/Stat";
import { deleteTransaction, loadStatementPage } from "@/lib/actions/transactions";
import { hueColor } from "@/lib/colors";
import type { AccountOption, CategoryOption, StatementEntryDTO, StatementFilters, StatementStats } from "@/lib/transactions";
import { btn, card, iconBtn, page, searchInput, statGrid, txIco, txRow } from "@/lib/ui";

type TypeFilter = "tudo" | "entradas" | "saidas";

const typeOptions = [
  { value: "tudo", label: "Tudo" },
  { value: "entradas", label: "Entradas" },
  { value: "saidas", label: "Saídas" },
] as const;

interface DayGroup {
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
  accounts: AccountOption[];
  filters: StatementFilters;
}

function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

export function ExtratoView({ entries, cardEntries, stats, total, includeCards, categories, accounts, filters }: ExtratoViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState(filters.q ?? "");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EditableEntry | null>(null);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [extra, setExtra] = useState<StatementEntryDTO[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const firstRender = useRef(true);

  const buildParams = (merged: StatementFilters & { q: string }, cards: boolean) => {
    const params = new URLSearchParams();
    if (merged.q) params.set("q", merged.q);
    if (merged.categoryId) params.set("categoria", merged.categoryId);
    if (merged.accountId) params.set("conta", merged.accountId);
    if (merged.type) params.set("tipo", merged.type);
    if (merged.month) params.set("mes", merged.month);
    if (cards) params.set("cartao", "1");
    return params;
  };

  const applyFilters = (next: Partial<StatementFilters>, cards = includeCards) => {
    const params = buildParams({ ...filters, q, ...next }, cards);
    router.replace(params.size ? `${pathname}?${params}` : pathname, { scroll: false });
  };

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const handle = setTimeout(() => applyFilters({ q }), 350);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const handleDelete = async (entry: StatementEntryDTO) => {
    const message = entry.isTransfer
      ? "Excluir esta transferência? As duas pontas serão removidas e os saldos, revertidos."
      : `Excluir "${entry.description}"? O saldo da conta será revertido.`;
    if (!window.confirm(message)) return;
    await deleteTransaction(entry.id);
    router.refresh();
  };

  const handleLoadMore = async () => {
    setLoadingMore(true);
    try {
      const next = await loadStatementPage(filters, entries.length + extra.length);
      setExtra((prev) => [...prev, ...next]);
    } finally {
      setLoadingMore(false);
    }
  };

  const txList = [...entries, ...extra];
  const merged = includeCards ? [...txList, ...cardEntries] : txList;
  merged.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const groups: DayGroup[] = [];
  merged.forEach((entry) => {
    const last = groups[groups.length - 1];
    if (last && last.day === entry.dayLabel) last.items.push(entry);
    else groups.push({ day: entry.dayLabel, weekday: entry.weekday, items: [entry] });
  });

  const hasFilters = Boolean(filters.q || filters.categoryId || filters.accountId || filters.type || filters.month);
  const hasMore = txList.length < total;

  const activeChips: { key: string; label: string; onRemove: () => void }[] = [];
  if (filters.month) {
    activeChips.push({ key: "month", label: monthLabel(filters.month), onRemove: () => applyFilters({ month: undefined }) });
  }
  if (filters.categoryId) {
    const cat = categories.find((c) => c.id === filters.categoryId);
    if (cat) activeChips.push({ key: "cat", label: cat.name, onRemove: () => applyFilters({ categoryId: undefined }) });
  }
  if (filters.accountId) {
    const acc = accounts.find((a) => a.id === filters.accountId);
    if (acc) activeChips.push({ key: "acc", label: acc.name, onRemove: () => applyFilters({ accountId: undefined }) });
  }
  if (filters.type) {
    activeChips.push({
      key: "type",
      label: filters.type === "entradas" ? "Entradas" : "Saídas",
      onRemove: () => applyFilters({ type: undefined }),
    });
  }

  const clearAll = () => {
    setQ("");
    applyFilters({ categoryId: undefined, accountId: undefined, type: undefined, month: undefined, q: "" });
  };

  return (
    <>
      <div className={page}>
        <PageHeader title="Extrato" sub={`${stats.count} ${stats.count === 1 ? "lançamento" : "lançamentos"}`}>
          <AddBtn onClick={() => { setEditing(null); setModalOpen(true); }}>Lançar manual</AddBtn>
        </PageHeader>

        <div className={statGrid}>
          <Stat label="Entradas" span={4}>
            <Money value={stats.income} size={25} weight={700} display dimOpacity={0.45} color="var(--pos)" />
          </Stat>
          <Stat label="Saídas" span={4} foot="Transferências e cartão não contam como saída">
            <Money value={stats.expense} size={25} weight={700} display dimOpacity={0.45} color="var(--neg)" />
          </Stat>
          <Stat label="Resultado do período" span={4}>
            <Money value={stats.net} size={25} weight={700} display dimOpacity={0.45} color={stats.net >= 0 ? "var(--pos)" : "var(--text)"} />
          </Stat>
        </div>

        <section className={`${card} col-span-12 gap-0`}>
          {/* Filter bar */}
          <div className="mb-0 flex flex-wrap items-center gap-2 border-b border-border pb-3.5">
            {/* Search */}
            <label className="flex h-9.5 w-72 flex-none cursor-text items-center gap-2 rounded-field border border-border bg-surface-2 px-3.25 text-faint transition hover:border-border-strong focus-within:border-accent focus-within:bg-surface focus-within:ring-2 focus-within:ring-accent-soft">
              <Icon name="search" size={15} />
              <input
                className={searchInput}
                placeholder="Buscar lançamento…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              {q && (
                <button
                  className="flex flex-none cursor-pointer items-center text-faint hover:text-text"
                  onClick={() => setQ("")}
                >
                  <Icon name="close" size={13} />
                </button>
              )}
            </label>

            {/* Month/period filter */}
            <label
              className={`inline-flex h-9.5 cursor-pointer items-center gap-2 rounded-field border px-3.25 text-[13px] font-medium transition-colors has-[:focus]:border-accent has-[:focus]:ring-2 has-[:focus]:ring-accent-soft ${
                filters.month
                  ? "border-accent bg-accent-soft text-accent-soft-text"
                  : "border-border bg-surface text-text hover:border-border-strong hover:bg-surface-hover"
              }`}
              title="Filtrar por mês"
            >
              <Icon name="calendar" size={15} />
              <input
                type="month"
                value={filters.month ?? ""}
                onChange={(e) => applyFilters({ month: e.target.value || undefined })}
                className="bg-transparent text-[13px] font-medium text-inherit outline-none [color-scheme:light_dark]"
              />
            </label>

            {/* Category select */}
            <Select
              value={filters.categoryId ?? ""}
              options={[{ value: "", label: "Todas as categorias" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
              onChange={(value) => applyFilters({ categoryId: value || undefined })}
              icon="grid"
            />

            {/* Account select */}
            <Select
              value={filters.accountId ?? ""}
              options={[{ value: "", label: "Todas as contas" }, ...accounts.map((a) => ({ value: a.id, label: a.name, sublabel: a.bank }))]}
              onChange={(value) => applyFilters({ accountId: value || undefined })}
              icon="wallet"
            />

            <div className="min-w-2 flex-1" />

            {/* Card toggle */}
            <button
              className={`inline-flex h-9.5 cursor-pointer items-center gap-1.75 rounded-field border px-3.25 text-[13px] font-medium transition-colors ${
                includeCards
                  ? "border-accent bg-accent-soft text-accent-soft-text"
                  : "border-border bg-surface text-muted hover:border-border-strong hover:text-text"
              }`}
              onClick={() => applyFilters({}, !includeCards)}
              title="Mostrar gastos de cartão"
            >
              <Icon name="card" size={15} />
              Cartão
            </button>

            {/* Type segmented */}
            <Segmented
              value={(filters.type ?? "tudo") as TypeFilter}
              options={typeOptions}
              onChange={(value) => applyFilters({ type: value === "tudo" ? undefined : value })}
            />

            {/* Categories management */}
            <button
              className={`${iconBtn} size-9.5`}
              onClick={() => setCatModalOpen(true)}
              title="Gerenciar categorias"
            >
              <Icon name="gear" size={16} />
            </button>
          </div>

          {/* Active filter chips */}
          {(activeChips.length > 0 || q) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-3 pb-1">
              {q && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-0.75 text-[12px] font-medium text-muted">
                  <Icon name="search" size={11} />
                  <span className="max-w-[140px] truncate">{q}</span>
                  <button className="flex cursor-pointer items-center text-faint hover:text-text" onClick={() => setQ("")}>
                    <Icon name="close" size={11} />
                  </button>
                </span>
              )}
              {activeChips.map((chip) => (
                <button
                  key={chip.key}
                  className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-2.5 py-0.75 text-[12px] font-medium text-accent-soft-text transition-colors hover:brightness-[0.95]"
                  onClick={chip.onRemove}
                >
                  <span className="max-w-[160px] truncate">{chip.label}</span>
                  <Icon name="close" size={11} />
                </button>
              ))}
              {(activeChips.length > 1 || (activeChips.length > 0 && q)) && (
                <button
                  className="ml-1 text-[12px] font-medium text-faint underline-offset-2 hover:text-text hover:underline"
                  onClick={clearAll}
                >
                  Limpar tudo
                </button>
              )}
            </div>
          )}

          {/* Empty state */}
          {groups.length === 0 && (
            <div className="py-12 text-center text-sm text-muted">
              {hasFilters || q
                ? "Nenhum lançamento encontrado com esses filtros."
                : "Nenhum lançamento ainda — clique em “Lançar manual” para registrar o primeiro."}
            </div>
          )}

          {/* Day groups */}
          {groups.map((group) => {
            const dayTotal = group.items.reduce((s, t) => s + (t.source === "card" ? 0 : t.amount), 0);
            return (
              <div key={group.day}>
                <div className="flex items-baseline gap-2 px-2 pt-4 pb-2.25">
                  <span className="text-[12.5px] font-bold tracking-[0.01em] text-text">{group.day}</span>
                  <span className="text-xs font-medium text-faint">{group.weekday}</span>
                  <span className="ml-auto text-[12.5px] font-semibold text-muted">
                    <Money value={dayTotal} size={12.5} weight={600} color={dayTotal >= 0 ? "var(--pos)" : "var(--muted)"} />
                  </span>
                </div>
                {group.items.map((entry) => {
                  const isCard = entry.source === "card";
                  const editable = !isCard && !entry.isTransfer && (entry.kind === "ENTRADA" || entry.kind === "SAIDA");
                  return (
                    <div
                      className={`group grid grid-cols-[1fr_155px_175px_110px_68px] items-center gap-3 ${txRow}`}
                      key={`${entry.source}-${entry.id}`}
                    >
                      {/* Description */}
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={txIco}
                          style={{
                            color: isCard
                              ? "var(--faint)"
                              : entry.kind === "ENTRADA"
                              ? "var(--pos)"
                              : entry.kind === "MOVIMENTACAO"
                              ? "var(--accent)"
                              : "var(--muted)",
                            flexShrink: 0,
                          }}
                        >
                          <Icon
                            name={isCard ? "card" : entry.kind === "ENTRADA" ? "arrow" : entry.kind === "MOVIMENTACAO" ? "trend" : "card"}
                            size={15}
                          />
                        </span>
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate text-sm font-semibold text-text">{entry.description}</span>
                          {isCard && (
                            <span className="text-[11px] font-medium text-faint">Cartão de crédito</span>
                          )}
                        </div>
                      </div>

                      {/* Category */}
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="size-2 shrink-0 rounded-[3px]"
                          style={{ background: entry.categoryHue != null ? hueColor(entry.categoryHue) : "var(--faint)" }}
                        />
                        <span className="truncate text-[13px] text-muted">
                          {entry.categoryName ?? (entry.isTransfer ? "Transferência" : "Sem categoria")}
                        </span>
                      </div>

                      {/* Account + Bank */}
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-[13px] text-muted">{entry.accountName}</span>
                        {entry.accountBank && (
                          <span className="truncate text-[11px] text-faint">{entry.accountBank}</span>
                        )}
                      </div>

                      {/* Amount */}
                      <div className="text-right">
                        <Money
                          value={entry.amount}
                          size={14}
                          weight={650}
                          color={entry.amount > 0 ? "var(--pos)" : isCard ? "var(--muted)" : "var(--text)"}
                        />
                      </div>

                      {/* Actions */}
                      {isCard ? (
                        <div className="flex justify-end">
                          <Link
                            className={`${iconBtn} size-7.5 opacity-0 transition-opacity group-hover:opacity-100`}
                            href="/cartoes"
                            title="Ver no cartão"
                          >
                            <Icon name="arrow" size={14} />
                          </Link>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-0.5">
                          {editable && (
                            <button
                              className={`${iconBtn} size-7.5 opacity-0 transition-opacity group-hover:opacity-100`}
                              onClick={() =>
                                setEditing({
                                  id: entry.id,
                                  kind: entry.kind as "ENTRADA" | "SAIDA",
                                  description: entry.description,
                                  amount: Math.abs(entry.amount),
                                  date: entry.date,
                                  accountId: entry.accountId,
                                  categoryId: entry.categoryId,
                                })
                              }
                              title="Editar lançamento"
                            >
                              <Icon name="gear" size={14} />
                            </button>
                          )}
                          <button
                            className={`${iconBtn} size-7.5 opacity-0 transition-opacity group-hover:opacity-100 hover:text-neg`}
                            onClick={() => handleDelete(entry)}
                            title="Excluir lançamento"
                          >
                            <svg
                              width="14"
                              height="14"
                              viewBox="0 0 20 20"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.7"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M3.5 5.5h13M8 5V3.5h4V5M5.5 5.5l.8 11a1.5 1.5 0 001.5 1.4h4.4a1.5 1.5 0 001.5-1.4l.8-11M8.2 9v5M11.8 9v5" />
                            </svg>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}

          {hasMore && (
            <div className="flex justify-center pt-4">
              <button className={btn} onClick={handleLoadMore} disabled={loadingMore}>
                {loadingMore && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
                Carregar mais
              </button>
            </div>
          )}
        </section>
      </div>

      {(modalOpen || editing) && (
        <TransactionModal
          accounts={accounts}
          categories={categories}
          editing={editing ?? undefined}
          onClose={() => { setModalOpen(false); setEditing(null); }}
        />
      )}
      {catModalOpen && <CategoriesModal categories={categories} onClose={() => setCatModalOpen(false)} />}
    </>
  );
}
