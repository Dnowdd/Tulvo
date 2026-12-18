import { Fragment, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Icon, type IconName } from "@/components/ui/Icon";
import { TagChip } from "@/components/tags/TagChip";
import { Money } from "@/components/ui/Money";
import { suggestCategories } from "@/lib/actions/ai";
import { fmt } from "@/lib/format";
import { isPlausibleBankMatch, isPlausibleTransferMatch } from "@/lib/pluggy/bank-reconciliation";
import {
  statementDescription,
  type ImportCandidate,
  type ImportPreviewRow,
  type ImportReason,
} from "@/lib/statement-import-types";
import { btn } from "@/lib/ui";
import { ImportField, ImportInput, ImportSelect } from "./ImportFields";
import { Checkbox } from "@/components/ui/Checkbox";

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
  descriptionEdited?: boolean;
  categoryId: string;
  merchantId?: string;
  transfer: boolean;
  transferAccountId?: string;
  counterpartTransactionId?: string;
  reviewed: boolean;
}

export type ReviewFilter = "all" | "found" | "review" | "new" | "recorded";
type ReviewGroup = Exclude<ReviewFilter, "all">;

export function hasSelectedPendingTransfer(row: ImportPreviewRow, choice: ReviewChoice) {
  return (
    !row.existingId &&
    (choice.action === "import" || choice.action === "match") &&
    choice.transfer &&
    Boolean(row.pendingTransferAccountId && row.pendingTransferExternalId) &&
    choice.transferAccountId === row.pendingTransferAccountId &&
    !choice.counterpartTransactionId
  );
}

export function chosenImportDescription(row: ImportPreviewRow, choice: ReviewChoice) {
  return choice.transfer && !choice.descriptionEdited ? statementDescription(row) : choice.description;
}

function reviewGroups(rows: ImportPreviewRow[]) {
  const initial = initialChoices(rows);
  const groups = new Map<number, ReviewGroup>();
  for (const row of rows) {
    if (row.existingId) groups.set(row.line, "recorded");
    else if (
      initial[row.line].action === "match" ||
      hasSelectedPendingTransfer(row, initial[row.line]) ||
      (row.ownTransfer && initial[row.line].reviewed)
    )
      groups.set(row.line, "found");
    else if (row.ownTransfer) groups.set(row.line, "review");
    else groups.set(row.line, row.candidates.length || row.split ? "review" : "new");
  }
  return groups;
}

const reviewPageSize = 10;

type ReviewT = ReturnType<typeof useTranslations<"statementImport.review">>;

function candidateLabel(candidate: ImportCandidate, locale: string) {
  return formatDate(candidate.date, locale) + " · " + candidate.description;
}

function hasConflictingBankIdentity(candidate: ImportCandidate) {
  return candidate.reasons.some(({ code }) => code === "conflictingBankIdentity");
}

function formatDate(date: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "short", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"));
}

function reasonLabel(reason: ImportReason, t: ReviewT) {
  switch (reason.code) {
    case "sameAmountDaysApart":
    case "oppositeDaysApart":
      return t(`reasons.${reason.code}`, { days: reason.days });
    case "consecutive":
      return t("reasons.consecutive", { count: reason.count });
    default:
      return t(`reasons.${reason.code}`);
  }
}

export function initialChoices(rows: ImportPreviewRow[]) {
  const choices: Record<number, ReviewChoice> = {};
  const claimed = new Set(rows.flatMap((row) => (row.existingId ? [row.existingId] : [])));
  const ranked = [...rows].sort(
    (left, right) => (right.candidates[0]?.confidence ?? 0) - (left.candidates[0]?.confidence ?? 0),
  );
  for (const entry of ranked) {
    const [first] = entry.candidates;
    const canMatch = first && first.confidence >= 85 && !claimed.has(first.id) && !hasConflictingBankIdentity(first);
    const action = entry.existingId ? "skip" : canMatch ? "match" : first || entry.split ? "skip" : "import";
    const transactionId = action === "match" ? first.id : undefined;
    if (transactionId) claimed.add(transactionId);
    const pairedAccount =
      entry.pendingTransferExternalId && (action === "import" || (action === "match" && !first.isTransfer))
        ? entry.pendingTransferAccountId
        : undefined;
    const ownTransfer = entry.ownTransfer && action === "import";
    const ownCounterpart =
      ownTransfer && !pairedAccount
        ? entry.transferCandidates.find((item) => !hasConflictingBankIdentity(item))
        : undefined;
    choices[entry.line] = {
      action,
      transactionId,
      description: entry.ruleSuggestion?.description ?? statementDescription(entry),
      categoryId: entry.ruleSuggestion?.categoryId ?? entry.suggestedCategoryId ?? "",
      merchantId: entry.ruleSuggestion?.merchant?.id,
      transfer: Boolean(pairedAccount) || ownTransfer,
      transferAccountId: pairedAccount ?? ownCounterpart?.accountId,
      counterpartTransactionId: ownCounterpart?.id,
      divide: true,
      reviewed:
        Boolean(entry.existingId || pairedAccount) || (ownTransfer ? Boolean(ownCounterpart) : action !== "skip"),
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
  const t = useTranslations("statementImport.review.ai");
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
        date: row.date,
      })),
    );
    setPending(false);
    if (!result.ok) return setMessage({ tone: "neg", text: result.error });
    const entries = Object.entries(result.data);
    for (const [line, categoryId] of entries) onChange(Number(line), { categoryId });
    setMessage({
      tone: "pos",
      text: entries.length === 0 ? t("noneSure") : t("categorized", { done: entries.length, total: missing.length }),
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
          <>{t("missing", { count: missing.length })}</>
        )}
      </p>
      {missing.length > 0 && (
        <button
          type="button"
          onClick={() => void run()}
          disabled={disabled || pending}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[20px] border border-border bg-surface px-3.5 text-[13px] font-semibold text-text transition hover:bg-surface-hover disabled:cursor-default disabled:opacity-60"
        >
          {pending ? t("working") : t("action")}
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
  const t = useTranslations("statementImport.review");
  const locale = useLocale();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [expandedLine, setExpandedLine] = useState<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const query = search.trim().toLocaleLowerCase(locale);
  const searched = query
    ? rows.filter((row) =>
        [
          t("lineKeyword", { line: row.line }),
          row.date,
          formatDate(row.date, locale),
          row.description,
          row.detail ?? "",
          fmt(row.amountCents / 100),
          choices[row.line].description,
        ].some((value) => value.toLocaleLowerCase(locale).includes(query)),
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
    { id: "all" as const, label: t("filters.all"), count: searched.length },
    { id: "review" as const, label: t("filters.review"), count: counts.review },
    { id: "found" as const, label: t("filters.found"), count: counts.found },
    { id: "new" as const, label: t("filters.new"), count: counts.new },
    { id: "recorded" as const, label: t("filters.recorded"), count: counts.recorded },
  ].filter(({ id, count }) => id === "all" || id === filter || count > 0);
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
    <section aria-label={t("ariaLabel")} className="@container min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3
            ref={heading}
            tabIndex={-1}
            className="rounded-sm text-xl font-bold tracking-tight text-text outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {accountName}
          </h3>
        </div>
        <div className="w-full @xl:w-64">
          <ImportInput
            type="search"
            aria-label={t("searchLabel")}
            placeholder={t("searchLabel")}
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
          className="mb-4 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 rounded-field border border-warn/40 bg-warn-soft px-4 py-3 text-text @lg:flex @lg:items-center"
        >
          <span aria-hidden="true" className="text-warn">
            <Icon name="help" size={20} />
          </span>
          <p className="min-w-0 flex-1 text-sm leading-relaxed">
            <strong className="font-bold">{t("pending.title", { count: pending })}</strong> {t("pending.description")}
          </p>
          {filter !== "review" && (
            <button
              type="button"
              className={`${btn} col-start-2 min-h-11 justify-self-start border-warn/50`}
              onClick={() => {
                onFilter("review");
                setPage(1);
                setExpandedLine(null);
              }}
            >
              {t("pending.action")}
            </button>
          )}
        </div>
      )}
      <div aria-label={t("filterGroup")} role="group" className="mb-3 flex flex-wrap gap-1.5">
        {filters.map(({ id, label, count }) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            className={`flex min-h-10 cursor-pointer items-center gap-1.5 rounded-field border px-3 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-accent ${filter === id ? "border-accent/40 bg-accent-soft text-accent-soft-text" : "border-border bg-surface text-muted hover:bg-surface-hover hover:text-text"}`}
            onClick={() => {
              onFilter(id);
              setPage(1);
              setExpandedLine(null);
            }}
          >
            {label} <span className="font-bold tabular-nums">{count}</span>
          </button>
        ))}
      </div>
      {filter !== "all" && (
        <p className="mb-3 text-sm leading-relaxed text-muted" aria-live="polite">
          {filter === "found" && visibleRows.some((row) => hasSelectedPendingTransfer(row, choices[row.line]))
            ? t("help.foundWithTransfers")
            : t(`help.${filter}`)}
        </p>
      )}
      {visibleRows.length ? (
        <div className="overflow-hidden rounded-field border border-border bg-surface">
          <table role="table" className="w-full table-fixed border-collapse text-left text-text @max-2xl:block">
            <caption className="sr-only">{t("table.caption")}</caption>
            <thead className="bg-surface-2 text-sm font-semibold text-muted @max-2xl:sr-only">
              <tr>
                <th scope="col" className="w-27 px-3 py-3">
                  {t("table.date")}
                </th>
                <th scope="col" className="px-3 py-3">
                  {t("table.description")}
                </th>
                <th scope="col" className="w-[21%] px-3 py-3 text-right">
                  {t("table.amount")}
                </th>
                <th scope="col" className="w-[28%] px-3 py-3">
                  {t("table.decision")}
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
          {search ? t("emptySearch") : t("emptyFilter")}
        </p>
      )}
      {pages > 1 && (
        <nav
          aria-label={t("pagination.ariaLabel")}
          className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted"
        >
          <span aria-live="polite">{t("pagination.page", { current: currentPage, total: pages })}</span>
          <div className="flex gap-2">
            <button
              type="button"
              className={`${btn} min-h-11 disabled:opacity-50`}
              disabled={currentPage === 1}
              onClick={() => changePage(currentPage - 1)}
            >
              {t("pagination.previous")}
            </button>
            <button
              type="button"
              className={`${btn} min-h-11 disabled:opacity-50`}
              disabled={currentPage === pages}
              onClick={() => changePage(currentPage + 1)}
            >
              {t("pagination.next")}
            </button>
          </div>
        </nav>
      )}
    </section>
  );
}

function decisionLabel(
  row: ImportPreviewRow,
  choice: ReviewChoice,
  t: ReviewT,
): { label: string; icon: IconName; style: string } {
  if (row.existingId) return { label: t("decision.recorded"), icon: "check", style: "text-pos" };
  if (!choice.reviewed) return { label: t("decision.undecided"), icon: "help", style: "text-warn" };
  if (choice.action === "split") {
    return {
      label: choice.divide ? t("decision.divide") : t("decision.sum"),
      icon: "check",
      style: "text-pos",
    };
  }
  if (choice.action === "skip") return { label: t("decision.skip"), icon: "close", style: "text-muted" };
  if (choice.transfer) return { label: t("decision.transfer"), icon: "transfer", style: "text-accent-soft-text" };
  if (choice.action === "match") return { label: t("decision.match"), icon: "check", style: "text-pos" };
  return { label: t("decision.import"), icon: "plus", style: "text-accent-soft-text" };
}

function rowTint(row: ImportPreviewRow, choice: ReviewChoice) {
  if (row.existingId) return "bg-pos-soft/60 shadow-[inset_4px_0_0_var(--pos)]";
  if (
    choice.action === "match" ||
    choice.action === "split" ||
    (choice.transfer && choice.counterpartTransactionId) ||
    hasSelectedPendingTransfer(row, choice)
  )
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
  const t = useTranslations("statementImport.review");
  const locale = useLocale();
  const panelId = useId();
  const unavailable = (id: string) => claimed.has(id) && claimed.get(id) !== row.line;
  const availableCandidates = row.candidates.filter(({ id }) => !unavailable(id));
  const candidate = availableCandidates.find(({ id }) => id === choice.transactionId) ?? availableCandidates[0];
  const categoryOptions = categories.filter(({ kind }) => kind === (row.amountCents < 0 ? "DESPESA" : "RECEITA"));
  const canTransfer =
    accounts.length > 0 &&
    (choice.action === "import" || (choice.action === "match" && !!choice.transactionId && !candidate?.isTransfer));
  const tint = rowTint(row, choice);
  const decision = decisionLabel(row, choice, t);
  const pluggyReason = row.pluggyReviewReason;
  const visibleCandidate =
    candidate && (!pluggyReason || choice.action === "match" || isPlausibleBankMatch(candidate))
      ? candidate
      : undefined;
  const oppositeCandidate =
    row.transferCandidates.find(({ id }) => id === choice.counterpartTransactionId) ??
    (pluggyReason === "ownTransfer" || pluggyReason === "possibleTransfer"
      ? row.transferCandidates.find((item) => !unavailable(item.id) && isPlausibleTransferMatch(item))
      : undefined);
  const reset = { transfer: false, transferAccountId: undefined, counterpartTransactionId: undefined };
  const pairedAccount = accounts.find(({ id }) => id === row.pendingTransferAccountId);
  const pairedTransfer = pairedAccount ? { ...reset, transfer: true, transferAccountId: pairedAccount.id } : reset;
  const split = row.split;
  const options: { value: string; title: string; detail?: string; blocked?: boolean; next: Partial<ReviewChoice> }[] = [
    ...(split
      ? [
          {
            value: "split",
            title: t("options.splitTitle", {
              count: split.lines.length,
              description: split.description,
              amount: fmt(split.amountCents / 100),
            }),
            detail: t("options.splitDetail", {
              date: formatDate(split.date, locale),
              lines: split.lines.join(", "),
            }),
            next: { action: "split" as const, transactionId: split.transactionId, reviewed: true, ...reset },
          },
        ]
      : []),
    ...availableCandidates.map((item) => ({
      value: "match:" + item.id,
      title: t("options.matchTitle", { label: candidateLabel(item, locale) }),
      detail: `${t("confidence", { score: item.confidence })} · ${item.reasons.map((reason) => reasonLabel(reason, t)).join(" · ")}`,
      blocked: hasConflictingBankIdentity(item),
      next: {
        action: "match" as const,
        transactionId: item.id,
        reviewed: true,
        ...(item.isTransfer ? reset : pairedTransfer),
      },
    })),
    {
      value: "import",
      title: t("options.importTitle"),
      detail: availableCandidates.length ? t("options.importDetail") : undefined,
      next: { action: "import", transactionId: undefined, reviewed: true, ...pairedTransfer },
    },
    {
      value: "skip",
      title: t("options.skipTitle"),
      detail: t("options.skipDetail"),
      next: { action: "skip", transactionId: undefined, reviewed: true, ...reset },
    },
  ];
  const selectedOption = choice.action === "match" ? "match:" + choice.transactionId : choice.action;
  const toggleLabel = expanded ? t("toggle.close") : row.existingId ? t("toggle.details") : t("toggle.review");
  const description = chosenImportDescription(row, choice);
  const changedDescription = choice.action === "import" && description && description !== statementDescription(row);
  const rule = row.ruleSuggestion;
  const ruleApplied =
    choice.action === "import" &&
    !choice.transfer &&
    ((rule?.description && rule.description === description) ||
      (rule?.categoryId && rule.categoryId === choice.categoryId) ||
      (rule?.merchant && rule.merchant.id === choice.merchantId) ||
      rule?.tags?.length);
  return (
    <>
      <tr
        role="row"
        className={`border-t border-border align-middle @max-2xl:grid @max-2xl:grid-cols-[minmax(0,1fr)_auto] @max-2xl:gap-x-2 @max-2xl:gap-y-1 @max-2xl:p-3 ${tint}`}
      >
        <td className="px-3 py-3 text-sm text-muted tabular-nums @max-2xl:col-span-2 @max-2xl:p-0">
          <time dateTime={row.date}>{formatDate(row.date, locale)}</time>
        </td>
        <td className="min-w-0 px-3 py-3 @max-2xl:p-0">
          {!pluggyReason && choice.action === "match" && candidate && (
            <span className="mb-1 block text-sm font-semibold wrap-anywhere text-pos">
              {t("row.inStatementAs", { description: candidate.description })}
            </span>
          )}
          {!pluggyReason && choice.action === "import" && choice.transfer && choice.counterpartTransactionId && (
            <span className="mb-1 block text-sm font-semibold wrap-anywhere text-pos">
              {t("row.inOtherAccountAs", {
                description:
                  row.transferCandidates.find(({ id }) => id === choice.counterpartTransactionId)?.description ?? "",
              })}
            </span>
          )}
          {pairedAccount && !row.existingId && (
            <span className="mb-1 block text-sm font-medium wrap-anywhere text-accent-soft-text">
              {t(hasSelectedPendingTransfer(row, choice) ? "row.pairedTransfer" : "row.pairedTransferAvailable", {
                account: pairedAccount.name,
              })}
            </span>
          )}
          {choice.action === "split" && row.split && (
            <span className="mb-1 block text-sm font-semibold wrap-anywhere text-pos">
              {t("row.partOf", { description: row.split.description, amount: fmt(row.split.amountCents / 100) })}
            </span>
          )}
          {!choice.reviewed && !pluggyReason && (
            <span className="mb-1 block text-sm font-semibold text-warn">
              {row.ownTransfer && choice.transfer ? t("row.ownTransfer") : t("row.mayExist")}
            </span>
          )}
          <div className="text-base leading-snug font-semibold wrap-anywhere">
            {changedDescription ? description : row.description}
          </div>
          {row.detail && !changedDescription && (
            <div className="mt-0.5 text-sm leading-snug wrap-anywhere text-muted">{row.detail}</div>
          )}
          {ruleApplied && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <p className="text-xs font-medium text-muted">{t("row.ruleApplied")}</p>
              {rule?.tags?.map((tag) => (
                <TagChip key={tag.id} name={tag.name} hue={tag.hue} />
              ))}
            </div>
          )}
          {pluggyReason && <p className="mt-1 text-sm leading-snug text-muted">{t(`pluggyReasons.${pluggyReason}`)}</p>}
          {pluggyReason && visibleCandidate && (
            <p
              className={`mt-1 text-sm leading-snug wrap-anywhere ${choice.action === "match" ? "text-pos" : "text-text"}`}
            >
              {t(choice.action === "match" ? "row.pluggyMatchedEntry" : "row.pluggyPossibleEntry", {
                description: visibleCandidate.description,
                date: formatDate(visibleCandidate.date, locale),
                amount: fmt(row.amountCents / 100),
              })}
            </p>
          )}
          {pluggyReason && oppositeCandidate && (
            <p className="mt-1 text-sm leading-snug wrap-anywhere text-text">
              {t("row.pluggyOppositeEntry", {
                description: oppositeCandidate.description,
                date: formatDate(oppositeCandidate.date, locale),
                amount: fmt(-row.amountCents / 100),
              })}
            </p>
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
            aria-label={t("row.toggleAria", { action: toggleLabel, line: row.line, decision: decision.label })}
            aria-describedby={!row.existingId && visibleCandidate ? panelId + "-confidence" : undefined}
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
                {!row.existingId && visibleCandidate && (
                  <span id={panelId + "-confidence"} className="block text-sm font-normal text-muted">
                    {t("confidence", { score: visibleCandidate.confidence })}
                  </span>
                )}
                {!row.existingId && !pluggyReason && row.possibleTransfer && !choice.transfer && (
                  <span className="block text-sm font-normal text-muted">{t("row.possibleTransfer")}</span>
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
            <div className="mb-2 text-base font-bold text-text">{t("details.title", { line: row.line })}</div>
            {row.existingId ? (
              <div className="space-y-2 text-sm leading-relaxed text-muted">
                <p>{row.identityReason === "bank-id" ? t("details.bankId") : t("details.previousImport")}</p>
                {row.existingDescription && (
                  <p>
                    <span className="font-semibold text-text">{t("details.currentName")}</span>
                    <span className="block wrap-anywhere">{row.existingDescription}</span>
                  </p>
                )}
              </div>
            ) : (
              <>
                {availableCandidates.length === 0 && row.candidates.length > 0 && (
                  <p className="mb-3 text-sm leading-relaxed text-muted">{t("details.similarLinked")}</p>
                )}
                <fieldset disabled={disabled} className="mb-4 min-w-0">
                  <legend className="mb-2 text-sm font-semibold text-text">
                    {availableCandidates.length || split ? t("details.question") : t("details.questionNoMatch")}
                  </legend>
                  <div className="grid gap-2">
                    {options.map((option) => {
                      const checked = selectedOption === option.value;
                      return (
                        <Fragment key={option.value}>
                          <label
                            className={`flex min-h-12 items-start gap-3 rounded-field border px-3 py-2.5 transition-colors ${option.blocked ? "cursor-not-allowed border-border bg-surface text-muted" : checked ? (option.value.startsWith("match:") || option.value === "split" ? "cursor-pointer border-pos bg-pos-soft" : "cursor-pointer border-accent bg-accent-soft") : "cursor-pointer border-border bg-surface hover:bg-surface-hover"}`}
                          >
                            <input
                              type="radio"
                              name={panelId + "-decision"}
                              checked={checked}
                              disabled={option.blocked}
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
                              <Checkbox
                                checked={choice.divide}
                                onChange={(event) => onChange({ divide: event.currentTarget.checked })}
                                boxClassName="mt-1"
                              />
                              <span className="min-w-0 text-sm">
                                <span className="block font-semibold text-text">
                                  {t("divide.label", { count: split.lines.length })}
                                </span>
                                <span className="mt-0.5 block text-muted">
                                  {choice.divide
                                    ? t("divide.on", {
                                        description: split.description,
                                        amount: fmt(split.amountCents / 100),
                                        count: split.lines.length,
                                      })
                                    : t("divide.off", {
                                        amount: fmt(split.amountCents / 100),
                                        count: split.lines.length,
                                      })}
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
                    <ImportField label={t("fields.category")}>
                      <ImportSelect
                        disabled={disabled}
                        value={choice.categoryId}
                        options={[
                          { value: "", label: t("fields.noCategory") },
                          ...categoryOptions.map((item) => ({ value: item.id, label: item.name })),
                        ]}
                        onValueChange={(categoryId) => onChange({ categoryId })}
                      />
                    </ImportField>
                  )}

                  {choice.action === "import" && (
                    <ImportField label={t("fields.description")}>
                      <ImportInput
                        maxLength={80}
                        disabled={disabled}
                        value={description}
                        onChange={(event) =>
                          onChange({ description: event.currentTarget.value, descriptionEdited: true })
                        }
                      />
                    </ImportField>
                  )}
                  {choice.action === "import" && !choice.transfer && row.ruleSuggestion?.merchant && (
                    <ImportField label={t("fields.merchant")}>
                      <ImportSelect
                        disabled={disabled}
                        value={choice.merchantId ?? ""}
                        options={[
                          { value: "", label: t("fields.noMerchant") },
                          { value: row.ruleSuggestion.merchant.id, label: row.ruleSuggestion.merchant.name },
                        ]}
                        onValueChange={(merchantId) => onChange({ merchantId })}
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
  const t = useTranslations("statementImport.review");
  const locale = useLocale();
  const counterpartOptions = row.transferCandidates.filter(
    (item) => item.accountId === choice.transferAccountId && !unavailable(item.id),
  );
  const selectableCounterparts = counterpartOptions.filter((item) => !hasConflictingBankIdentity(item));
  const hasConflictingCounterpart = selectableCounterparts.length < counterpartOptions.length;
  const direction = row.amountCents > 0 ? t("transfer.income") : t("transfer.expense");
  const pairedAccount = accounts.find(({ id }) => id === row.pendingTransferAccountId);
  return (
    <>
      <ImportField label={t("transfer.type")}>
        <ImportSelect
          value={choice.transfer ? "transfer" : "regular"}
          disabled={disabled}
          options={[
            { value: "regular", label: choice.action === "match" ? t("transfer.keepType") : direction },
            { value: "transfer", label: t("transfer.betweenAccounts") },
          ]}
          onValueChange={(value) =>
            onChange({
              transfer: value === "transfer",
              transferAccountId: value === "transfer" ? pairedAccount?.id : undefined,
              counterpartTransactionId: undefined,
              reviewed: value !== "transfer" || Boolean(pairedAccount),
            })
          }
        />
      </ImportField>
      {choice.transfer && (
        <>
          <ImportField label={row.amountCents > 0 ? t("transfer.sourceAccount") : t("transfer.destinationAccount")}>
            <ImportSelect
              value={choice.transferAccountId ?? ""}
              disabled={disabled}
              placeholder={t("transfer.chooseAccount")}
              options={accounts.map((item) => ({ value: item.id, label: `${item.name} · ${item.bank}` }))}
              onValueChange={(value) =>
                onChange({
                  transferAccountId: value,
                  counterpartTransactionId:
                    value === pairedAccount?.id
                      ? undefined
                      : row.transferCandidates.find(
                          (item) =>
                            item.accountId === value && !unavailable(item.id) && !hasConflictingBankIdentity(item),
                        )?.id,
                  reviewed: Boolean(value),
                })
              }
            />
          </ImportField>
          {hasConflictingCounterpart && <p className="text-sm text-muted">{t("reasons.conflictingBankIdentity")}</p>}
          {selectableCounterparts.length > 0 && (
            <ImportField label={t("transfer.counterpart")}>
              <ImportSelect
                value={choice.counterpartTransactionId ?? ""}
                disabled={disabled}
                options={[
                  {
                    value: "",
                    label:
                      choice.transferAccountId === pairedAccount?.id
                        ? t("transfer.usePendingCounterpart")
                        : t("transfer.createCounterpart"),
                  },
                  ...selectableCounterparts.map((item) => ({
                    value: item.id,
                    label: `${candidateLabel(item, locale)} · ${item.confidence}/100`,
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
