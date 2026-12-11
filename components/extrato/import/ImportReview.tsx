import { Fragment, useId, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { suggestCategories } from "@/lib/actions/ai";
import { fmt } from "@/lib/format";
import { statementDescription, type ImportCandidate, type ImportPreviewRow } from "@/lib/statement-import-types";
import { btn } from "@/lib/ui";
import { ImportField, ImportInput, ImportSelect } from "./ImportFields";

export interface ImportAccount {
  id: string;
  name: string;
  bank: string;
  balance: number;
}

export interface ImportCategory {
  id: string;
  name: string;
  kind: "RECEITA" | "DESPESA";
}

export interface ReviewChoice {
  action: "import" | "match" | "skip" | "split";
  transactionId?: string;
  divide: boolean;
  description: string;
  categoryId: string;
  transfer: boolean;
  transferAccountId?: string;
  counterpartTransactionId?: string;
  reviewed: boolean;
}

export type ReviewFilter = "all" | "found" | "review" | "new" | "recorded";
type ReviewGroup = Exclude<ReviewFilter, "all">;

function reviewGroups(rows: ImportPreviewRow[]) {
  const initial = initialChoices(rows);
  const groups = new Map<number, ReviewGroup>();
  for (const row of rows) {
    if (row.existingId) groups.set(row.line, "recorded");
    else if (initial[row.line].action === "match" || (row.ownTransfer && initial[row.line].reviewed))
      groups.set(row.line, "found");
    else if (row.ownTransfer) groups.set(row.line, "review");
    else groups.set(row.line, row.candidates.length || row.split ? "review" : "new");
  }
  return groups;
}

const dateLabel = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });
const reviewPageSize = 10;

function candidateLabel(candidate: ImportCandidate) {
  return formatDate(candidate.date) + " · " + candidate.description;
}

function formatDate(date: string) {
  return dateLabel.format(new Date(date + "T00:00:00Z"));
}

export function initialChoices(rows: ImportPreviewRow[]) {
  const choices: Record<number, ReviewChoice> = {};
  const claimed = new Set(rows.flatMap((row) => (row.existingId ? [row.existingId] : [])));
  const ranked = [...rows].sort(
    (left, right) => (right.candidates[0]?.confidence ?? 0) - (left.candidates[0]?.confidence ?? 0),
  );
  for (const entry of ranked) {
    const [first] = entry.candidates;
    const canMatch = first && first.confidence >= 85 && !claimed.has(first.id);
    const action = entry.existingId ? "skip" : canMatch ? "match" : first || entry.split ? "skip" : "import";
    const transactionId = action === "match" ? first.id : undefined;
    if (transactionId) claimed.add(transactionId);
    const ownCounterpart = entry.ownTransfer && action === "import" ? entry.transferCandidates[0] : undefined;
    choices[entry.line] = {
      action,
      transactionId,
      description: statementDescription(entry),
      categoryId: entry.suggestedCategoryId ?? "",
      transfer: entry.ownTransfer && action === "import",
      transferAccountId: ownCounterpart?.accountId,
      counterpartTransactionId: ownCounterpart?.id,
      divide: true,
      reviewed:
        Boolean(entry.existingId) ||
        (entry.ownTransfer && action === "import" ? Boolean(ownCounterpart) : action !== "skip"),
    };
  }
  return choices;
}

export function pendingReviews(rows: ImportPreviewRow[], choices: Record<number, ReviewChoice>) {
  return rows.filter((row) => !choices[row.line].reviewed);
}

interface ReviewRowsProps {
  accountName: string;
  rows: ImportPreviewRow[];
  choices: Record<number, ReviewChoice>;
  accounts: ImportAccount[];
  categories: ImportCategory[];
  onChange: (line: number, next: Partial<ReviewChoice>) => void;
  disabled: boolean;
  filter: ReviewFilter;
  onFilter: (filter: ReviewFilter) => void;
  ai?: boolean;
}

function AiCategorize({
  rows,
  choices,
  onChange,
  disabled,
}: {
  rows: ImportPreviewRow[];
  choices: Record<number, ReviewChoice>;
  onChange: (line: number, next: Partial<ReviewChoice>) => void;
  disabled: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ tone: "pos" | "neg"; text: string } | null>(null);
  const missing = rows.filter((row) => {
    const choice = choices[row.line];
    return choice.action === "import" && !choice.transfer && !choice.categoryId;
  });
  if (missing.length === 0 && !message) return null;

  async function run() {
    setPending(true);
    setMessage(null);
    const result = await suggestCategories(
      missing.slice(0, 300).map((row) => ({
        key: String(row.line),
        description: choices[row.line].description,
        amount: row.amountCents / 100,
      })),
    );
    setPending(false);
    if (!result.ok) return setMessage({ tone: "neg", text: result.error });
    const entries = Object.entries(result.data);
    for (const [line, categoryId] of entries) onChange(Number(line), { categoryId });
    setMessage({
      tone: "pos",
      text:
        entries.length === 0
          ? "A IA não teve certeza sobre nenhuma linha. Escolha as categorias manualmente."
          : `${entries.length} de ${missing.length} lançamentos categorizados. Confira antes de salvar.`,
    });
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-field border border-border bg-surface-2 px-4 py-3">
      <span aria-hidden="true" className="text-accent-soft-text">
        <Icon name="sparkle" size={18} />
      </span>
      <p className="min-w-0 flex-1 text-sm leading-relaxed text-muted" role="status">
        {message ? (
          <span className={message.tone === "neg" ? "font-semibold text-neg" : "text-text"}>{message.text}</span>
        ) : (
          <>
            {missing.length === 1 ? "1 lançamento novo está" : `${missing.length} lançamentos novos estão`} sem
            categoria.
          </>
        )}
      </p>
      {missing.length > 0 && (
        <button
          type="button"
          onClick={() => void run()}
          disabled={disabled || pending}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[20px] border border-border bg-surface px-3.5 text-[13px] font-semibold text-text transition hover:bg-surface-hover disabled:cursor-default disabled:opacity-60"
        >
          {pending ? "Categorizando…" : "Categorizar com IA"}
        </button>
      )}
    </div>
  );
}

export function ReviewRows({
  accountName,
  rows,
  choices,
  accounts,
  categories,
  onChange,
  disabled,
  filter,
  onFilter,
  ai = false,
}: ReviewRowsProps) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [expandedLine, setExpandedLine] = useState<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const query = search.trim().toLocaleLowerCase("pt-BR");
  const searched = query
    ? rows.filter((row) =>
        [
          "linha " + row.line,
          row.date,
          formatDate(row.date),
          row.description,
          row.detail ?? "",
          fmt(row.amountCents / 100),
          choices[row.line].description,
        ].some((value) => value.toLocaleLowerCase("pt-BR").includes(query)),
      )
    : rows;
  const [groups] = useState(() => reviewGroups(rows));
  const groupOf = (row: ImportPreviewRow) => groups.get(row.line) ?? "new";
  const visibleRows = filter === "all" ? searched : searched.filter((row) => groupOf(row) === filter);
  const pages = Math.max(1, Math.ceil(visibleRows.length / reviewPageSize));
  const currentPage = Math.min(page, pages);
  const counts: Record<ReviewGroup, number> = { found: 0, review: 0, new: 0, recorded: 0 };
  for (const row of searched) counts[groupOf(row)]++;
  const pending = pendingReviews(rows, choices).length;
  const filters: { id: ReviewFilter; label: string; count: number }[] = [
    { id: "all" as const, label: "Todos", count: searched.length },
    { id: "review" as const, label: "Para revisar", count: counts.review },
    { id: "found" as const, label: "Encontrados", count: counts.found },
    { id: "new" as const, label: "Novos", count: counts.new },
    { id: "recorded" as const, label: "Já importados", count: counts.recorded },
  ].filter(({ id, count }) => id === "all" || id === filter || count > 0);
  const filterHelp: Record<ReviewFilter, string> = {
    all: "Verde: já existe no seu extrato e não será duplicado. Amarelo: precisa da sua decisão antes de continuar.",
    found:
      "Estas linhas já existem no seu extrato com o mesmo valor e data próxima. Elas serão vinculadas, sem duplicar o valor.",
    review:
      "Estas linhas precisam da sua decisão: podem já existir no extrato, somar um lançamento seu ou ser transferências entre as suas contas.",
    new: "Nenhum lançamento parecido foi encontrado. Estas linhas serão adicionadas como novas.",
    recorded: "Estas linhas vieram de uma importação anterior. O valor já está registrado.",
  };
  const claimed = new Map<string, number>();
  for (const row of rows) {
    const choice = choices[row.line];
    if (row.existingId) claimed.set(row.existingId, row.line);
    if (choice.action === "match" && choice.transactionId) claimed.set(choice.transactionId, row.line);
    if (choice.action !== "skip" && choice.transfer && choice.counterpartTransactionId) {
      claimed.set(choice.counterpartTransactionId, row.line);
    }
  }

  function changePage(next: number) {
    setPage(next);
    setExpandedLine(null);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest" });
  }

  return (
    <section aria-label="Lançamentos do extrato" className="@container min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 ref={heading} tabIndex={-1} className="text-xl font-bold tracking-tight text-text outline-none">
            {accountName}
          </h3>
        </div>
        <div className="w-full @xl:w-64">
          <ImportInput
            type="search"
            aria-label="Buscar lançamentos"
            placeholder="Buscar lançamentos"
            value={search}
            onChange={(event) => {
              setSearch(event.currentTarget.value);
              setPage(1);
              setExpandedLine(null);
            }}
          />
        </div>
      </div>
      {ai && <AiCategorize rows={rows} choices={choices} onChange={onChange} disabled={disabled} />}
      {pending > 0 && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center gap-3 rounded-field border border-warn/40 bg-warn-soft px-4 py-3 text-text"
        >
          <span aria-hidden="true" className="text-warn">
            <Icon name="help" size={20} />
          </span>
          <p className="min-w-0 flex-1 text-sm leading-relaxed">
            <strong className="font-bold">
              {pending === 1 ? "1 linha precisa" : pending + " linhas precisam"} da sua decisão.
            </strong>{" "}
            Elas podem já estar no seu extrato. Confira cada uma antes de continuar para não duplicar nem perder
            lançamentos.
          </p>
          {filter !== "review" && (
            <button
              type="button"
              className={`${btn} min-h-11 border-warn/50`}
              onClick={() => {
                onFilter("review");
                setPage(1);
                setExpandedLine(null);
              }}
            >
              Revisar agora
            </button>
          )}
        </div>
      )}
      <div aria-label="Filtrar lançamentos" role="group" className="mb-3 flex flex-wrap gap-1.5">
        {filters.map(({ id, label, count }) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            className={`flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-accent ${filter === id ? "border-accent bg-accent text-accent-text" : "border-border bg-surface text-muted hover:bg-surface-hover hover:text-text"}`}
            onClick={() => {
              onFilter(id);
              setPage(1);
              setExpandedLine(null);
            }}
          >
            {label} <span className="tabular-nums">({count})</span>
          </button>
        ))}
      </div>
      <p className="mb-3 text-sm leading-relaxed text-muted" aria-live="polite">
        {filterHelp[filter]}
      </p>
      {visibleRows.length ? (
        <div className="overflow-hidden rounded-field border border-border bg-surface">
          <table role="table" className="w-full table-fixed border-collapse text-left text-text @max-2xl:block">
            <caption className="sr-only">Prévia dos lançamentos e decisões para a importação</caption>
            <thead className="bg-surface-2 text-sm font-semibold text-muted @max-2xl:sr-only">
              <tr>
                <th scope="col" className="w-27 px-3 py-3">
                  Data
                </th>
                <th scope="col" className="px-3 py-3">
                  Descrição
                </th>
                <th scope="col" className="w-[21%] px-3 py-3 text-right">
                  Valor
                </th>
                <th scope="col" className="w-[28%] px-3 py-3">
                  Ao confirmar
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="@max-2xl:block">
              {visibleRows.slice((currentPage - 1) * reviewPageSize, currentPage * reviewPageSize).map((row) => (
                <ReviewRow
                  key={row.line}
                  row={row}
                  choice={choices[row.line]}
                  claimed={claimed}
                  accounts={accounts}
                  categories={categories}
                  disabled={disabled}
                  expanded={expandedLine === row.line}
                  onToggle={() => setExpandedLine(expandedLine === row.line ? null : row.line)}
                  onChange={(next) => onChange(row.line, next)}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-field border border-border px-4 py-6 text-center text-base text-muted">
          {search ? "Nenhum lançamento encontrado para essa busca." : "Nenhum lançamento neste filtro."}
        </p>
      )}
      {pages > 1 && (
        <nav
          aria-label="Páginas de revisão"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted"
        >
          <span aria-live="polite">
            Página {currentPage} de {pages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              className={`${btn} min-h-11 disabled:opacity-50`}
              disabled={currentPage === 1}
              onClick={() => changePage(currentPage - 1)}
            >
              Anterior
            </button>
            <button
              type="button"
              className={`${btn} min-h-11 disabled:opacity-50`}
              disabled={currentPage === pages}
              onClick={() => changePage(currentPage + 1)}
            >
              Próxima
            </button>
          </div>
        </nav>
      )}
    </section>
  );
}

function decisionLabel(row: ImportPreviewRow, choice: ReviewChoice): { label: string; icon: IconName; style: string } {
  if (row.existingId) return { label: "Já importado", icon: "check", style: "text-pos" };
  if (!choice.reviewed) return { label: "Decida esta linha", icon: "help", style: "text-warn" };
  if (choice.action === "split") {
    return { label: choice.divide ? "Dividir lançamento" : "Soma de linhas", icon: "check", style: "text-pos" };
  }
  if (choice.action === "skip") return { label: "Fica de fora", icon: "close", style: "text-muted" };
  if (choice.transfer) return { label: "Transferência", icon: "transfer", style: "text-accent-soft-text" };
  if (choice.action === "match") return { label: "Encontrado", icon: "check", style: "text-pos" };
  return { label: "Adicionar como novo", icon: "plus", style: "text-accent-soft-text" };
}

function rowTint(row: ImportPreviewRow, choice: ReviewChoice) {
  if (row.existingId) return "bg-pos-soft/60 shadow-[inset_4px_0_0_var(--pos)]";
  if (choice.action === "match" || choice.action === "split" || (choice.transfer && choice.counterpartTransactionId))
    return "bg-pos-soft shadow-[inset_4px_0_0_var(--pos)]";
  if (!choice.reviewed) return "bg-warn-soft shadow-[inset_4px_0_0_var(--warn)]";
  if (choice.action === "skip") return "bg-surface opacity-70";
  return "bg-surface";
}

function ReviewRow({
  row,
  choice,
  claimed,
  accounts,
  categories,
  disabled,
  expanded,
  onToggle,
  onChange,
}: {
  row: ImportPreviewRow;
  choice: ReviewChoice;
  claimed: Map<string, number>;
  accounts: ImportAccount[];
  categories: ImportCategory[];
  disabled: boolean;
  expanded: boolean;
  onToggle: () => void;
  onChange: (next: Partial<ReviewChoice>) => void;
}) {
  const panelId = useId();
  const unavailable = (id: string) => claimed.has(id) && claimed.get(id) !== row.line;
  const availableCandidates = row.candidates.filter(({ id }) => !unavailable(id));
  const candidate = availableCandidates.find(({ id }) => id === choice.transactionId) ?? availableCandidates[0];
  const categoryOptions = categories.filter(({ kind }) => kind === (row.amountCents < 0 ? "DESPESA" : "RECEITA"));
  const canTransfer =
    accounts.length > 0 &&
    (choice.action === "import" || (choice.action === "match" && !!choice.transactionId && !candidate?.isTransfer));
  const tint = rowTint(row, choice);
  const decision = decisionLabel(row, choice);
  const reset = { transfer: false, transferAccountId: undefined, counterpartTransactionId: undefined };
  const split = row.split;
  const options: { value: string; title: string; detail?: string; next: Partial<ReviewChoice> }[] = [
    ...(split
      ? [
          {
            value: "split",
            title: `Estas ${split.lines.length} linhas somam “${split.description}” de ${fmt(split.amountCents / 100)}`,
            detail: `${formatDate(split.date)} · linhas ${split.lines.join(", ")} do extrato. Você registrou um lançamento só e o banco mostra separado.`,
            next: { action: "split" as const, transactionId: split.transactionId, reviewed: true, ...reset },
          },
        ]
      : []),
    ...availableCandidates.map((item) => ({
      value: "match:" + item.id,
      title: "É este: " + candidateLabel(item),
      detail: `Confiança ${item.confidence}/100 · ${item.reason}`,
      next: { action: "match" as const, transactionId: item.id, reviewed: true, ...reset },
    })),
    {
      value: "import",
      title: "Adicionar como novo",
      detail: availableCandidates.length ? "Nenhum dos lançamentos acima é este." : undefined,
      next: { action: "import", transactionId: undefined, reviewed: true, ...reset },
    },
    {
      value: "skip",
      title: "Deixar de fora",
      detail: "Esta linha não será salva agora.",
      next: { action: "skip", transactionId: undefined, reviewed: true, ...reset },
    },
  ];
  const selectedOption = choice.action === "match" ? "match:" + choice.transactionId : choice.action;
  const toggleLabel = expanded ? "Fechar" : row.existingId ? "Detalhes" : "Revisar";
  const changedDescription =
    choice.action === "import" && choice.description && choice.description !== statementDescription(row);
  return (
    <>
      <tr
        role="row"
        className={`border-t border-border align-middle @max-2xl:grid @max-2xl:grid-cols-[minmax(0,1fr)_auto] @max-2xl:gap-x-2 @max-2xl:gap-y-1 @max-2xl:p-3 ${tint}`}
      >
        <td className="px-3 py-3 text-sm text-muted tabular-nums @max-2xl:col-span-2 @max-2xl:p-0">
          <time dateTime={row.date}>{formatDate(row.date)}</time>
        </td>
        <td className="min-w-0 px-3 py-3 @max-2xl:p-0">
          {choice.action === "match" && candidate && (
            <span className="mb-1 block text-sm font-semibold wrap-anywhere text-pos">
              No extrato como “{candidate.description}”
            </span>
          )}
          {choice.action === "import" && choice.transfer && choice.counterpartTransactionId && (
            <span className="mb-1 block text-sm font-semibold wrap-anywhere text-pos">
              Na outra conta como “
              {row.transferCandidates.find(({ id }) => id === choice.counterpartTransactionId)?.description}”
            </span>
          )}
          {choice.action === "split" && row.split && (
            <span className="mb-1 block text-sm font-semibold wrap-anywhere text-pos">
              Parte de “{row.split.description}” ({fmt(row.split.amountCents / 100)})
            </span>
          )}
          {!choice.reviewed && (
            <span className="mb-1 block text-sm font-semibold text-warn">
              {row.ownTransfer && choice.transfer
                ? "Pix para você mesmo · escolha a outra conta"
                : "Pode já existir · confira"}
            </span>
          )}
          <div className="text-base leading-snug font-semibold wrap-anywhere">
            {changedDescription ? choice.description : row.description}
          </div>
          {row.detail && !changedDescription && (
            <div className="mt-0.5 text-sm leading-snug wrap-anywhere text-muted">{row.detail}</div>
          )}
        </td>
        <td className="px-3 py-3 text-right @max-2xl:p-0">
          <Money
            value={row.amountCents / 100}
            size={16}
            dimOpacity={0.85}
            weight={700}
            color={row.amountCents > 0 ? "var(--pos)" : "var(--text)"}
          />
        </td>
        <td className="px-3 py-2 @max-2xl:col-span-2 @max-2xl:p-0">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={expanded ? panelId : undefined}
            onClick={onToggle}
            aria-label={`${toggleLabel} · linha ${row.line} · ${decision.label}`}
            aria-describedby={!row.existingId && candidate ? panelId + "-confidence" : undefined}
            className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-field py-1.5 pr-1 text-left text-sm font-semibold outline-none hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="flex min-w-0 items-start gap-1.5">
              <span className={`mt-0.5 shrink-0 ${decision.style}`}>
                <Icon name={decision.icon} size={16} />
              </span>
              <span>
                <span className={row.existingId ? "text-pos" : !choice.reviewed ? "text-warn" : undefined}>
                  {decision.label}
                </span>
                {!row.existingId && candidate && (
                  <span id={panelId + "-confidence"} className="block text-sm font-normal text-muted">
                    Confiança {candidate.confidence}/100
                  </span>
                )}
                {!row.existingId && row.possibleTransfer && !choice.transfer && (
                  <span className="block text-sm font-normal text-muted">Possível transferência</span>
                )}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-accent-soft-text">
              <span className="@2xl:@max-4xl:sr-only">{toggleLabel}</span>
              <span className={expanded ? "-rotate-90" : "rotate-90"}>
                <Icon name="chevron" size={15} />
              </span>
            </span>
          </button>
        </td>
      </tr>
      {expanded && (
        <tr id={panelId} role="row" className="@max-2xl:block">
          <td colSpan={4} className="border-t border-border bg-surface-2 p-3 @max-2xl:block @2xl:p-5">
            <div className="mb-2 text-base font-bold text-text">Detalhes da linha {row.line}</div>
            {row.existingId ? (
              <div className="space-y-2 text-sm leading-relaxed text-muted">
                <p>
                  {row.identityReason === "bank-id"
                    ? "O identificador do banco confirma que este lançamento já foi importado."
                    : "Este lançamento já foi incluído em uma importação anterior."}
                </p>
                {row.existingDescription && (
                  <p>
                    <span className="font-semibold text-text">Nome atual na conta</span>
                    <span className="block wrap-anywhere">{row.existingDescription}</span>
                  </p>
                )}
              </div>
            ) : (
              <>
                {availableCandidates.length === 0 && row.candidates.length > 0 && (
                  <p className="mb-3 text-sm leading-relaxed text-muted">
                    Os lançamentos parecidos já estão vinculados a outras linhas deste arquivo.
                  </p>
                )}
                <fieldset disabled={disabled} className="mb-4 min-w-0">
                  <legend className="mb-2 text-sm font-semibold text-text">
                    {availableCandidates.length || split
                      ? "Esta linha já está no seu extrato?"
                      : "O que fazer com esta linha?"}
                  </legend>
                  <div className="grid gap-2">
                    {options.map((option) => {
                      const checked = selectedOption === option.value;
                      return (
                        <Fragment key={option.value}>
                          <label
                            className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-field border px-3 py-2.5 transition-colors ${checked ? (option.value.startsWith("match:") || option.value === "split" ? "border-pos bg-pos-soft" : "border-accent bg-accent-soft") : "border-border bg-surface hover:bg-surface-hover"}`}
                          >
                            <input
                              type="radio"
                              name={panelId + "-decision"}
                              checked={checked}
                              onChange={() => onChange(option.next)}
                              className="mt-1 size-4 shrink-0 accent-accent"
                            />
                            <span className="min-w-0">
                              <span className="block text-sm font-semibold wrap-anywhere text-text">
                                {option.title}
                              </span>
                              {option.detail && (
                                <span className="mt-0.5 block text-sm wrap-anywhere text-muted">{option.detail}</span>
                              )}
                            </span>
                          </label>
                          {option.value === "split" && checked && split && (
                            <label className="ml-7 flex min-h-12 cursor-pointer items-start gap-3 rounded-field border border-border bg-surface px-3 py-2.5">
                              <input
                                type="checkbox"
                                checked={choice.divide}
                                onChange={(event) => onChange({ divide: event.currentTarget.checked })}
                                className="mt-1 size-4 shrink-0 accent-accent"
                              />
                              <span className="min-w-0 text-sm">
                                <span className="block font-semibold text-text">
                                  Dividir em {split.lines.length} lançamentos, um para cada linha do extrato
                                </span>
                                <span className="mt-0.5 block text-muted">
                                  {choice.divide
                                    ? `“${split.description}” deixa de ser um lançamento de ${fmt(split.amountCents / 100)} e vira ${split.lines.length}, com os valores do banco, o mesmo nome e a mesma categoria. O saldo não muda.`
                                    : `As ${split.lines.length} linhas ficam ligadas ao mesmo lançamento de ${fmt(split.amountCents / 100)}, sem alterar nada.`}
                                </span>
                              </span>
                            </label>
                          )}
                        </Fragment>
                      );
                    })}
                  </div>
                </fieldset>
                <div className="grid items-start gap-3 @xl:grid-cols-2">
                  {choice.action === "import" && !choice.transfer && (
                    <ImportField label="Categoria">
                      <ImportSelect
                        disabled={disabled}
                        value={choice.categoryId}
                        options={[
                          { value: "", label: "Sem categoria" },
                          ...categoryOptions.map((item) => ({ value: item.id, label: item.name })),
                        ]}
                        onValueChange={(categoryId) => onChange({ categoryId })}
                      />
                    </ImportField>
                  )}

                  {choice.action === "import" && (
                    <ImportField label="Descrição">
                      <ImportInput
                        maxLength={80}
                        disabled={disabled}
                        value={choice.description}
                        onChange={(event) => onChange({ description: event.currentTarget.value })}
                      />
                    </ImportField>
                  )}
                  {canTransfer && (
                    <TransferFields
                      row={row}
                      choice={choice}
                      accounts={accounts}
                      unavailable={unavailable}
                      disabled={disabled}
                      onChange={onChange}
                    />
                  )}
                </div>
              </>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

function TransferFields({
  row,
  choice,
  accounts,
  unavailable,
  disabled,
  onChange,
}: {
  row: ImportPreviewRow;
  choice: ReviewChoice;
  accounts: ImportAccount[];
  unavailable: (id: string) => boolean;
  disabled: boolean;
  onChange: (next: Partial<ReviewChoice>) => void;
}) {
  const counterpartOptions = row.transferCandidates.filter(
    ({ id, accountId }) => accountId === choice.transferAccountId && !unavailable(id),
  );
  const direction = row.amountCents > 0 ? "Entrada" : "Saída";
  return (
    <>
      <ImportField label="Tipo de lançamento">
        <ImportSelect
          value={choice.transfer ? "transfer" : "regular"}
          disabled={disabled}
          options={[
            { value: "regular", label: choice.action === "match" ? "Manter o tipo atual" : direction },
            { value: "transfer", label: "Transferência entre contas" },
          ]}
          onValueChange={(value) =>
            onChange({
              transfer: value === "transfer",
              transferAccountId: undefined,
              counterpartTransactionId: undefined,
              reviewed: value !== "transfer",
            })
          }
        />
      </ImportField>
      {choice.transfer && (
        <>
          <ImportField label={row.amountCents > 0 ? "Conta de origem" : "Conta de destino"}>
            <ImportSelect
              value={choice.transferAccountId ?? ""}
              disabled={disabled}
              placeholder="Escolha uma conta"
              options={accounts.map((item) => ({ value: item.id, label: `${item.name} · ${item.bank}` }))}
              onValueChange={(value) =>
                onChange({
                  transferAccountId: value,
                  counterpartTransactionId: row.transferCandidates.find(
                    (item) => item.accountId === value && !unavailable(item.id),
                  )?.id,
                  reviewed: Boolean(value),
                })
              }
            />
          </ImportField>
          {counterpartOptions.length > 0 && (
            <ImportField label="Lançamento na outra conta">
              <ImportSelect
                value={choice.counterpartTransactionId ?? ""}
                disabled={disabled}
                options={[
                  { value: "", label: "Criar lançamento na outra conta" },
                  ...counterpartOptions.map((item) => ({
                    value: item.id,
                    label: `${candidateLabel(item)} · ${item.confidence}/100`,
                  })),
                ]}
                onValueChange={(value) => onChange({ counterpartTransactionId: value || undefined })}
              />
            </ImportField>
          )}
        </>
      )}
    </>
  );
}
