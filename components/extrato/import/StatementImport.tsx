"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { ImportComplete, ImportNameOptions, ImportSummary, summarizeImport } from "./ImportSummary";
import { commitStatementImport, previewStatementImport } from "@/lib/actions/statement-import";
import { fetchPluggyStatement } from "@/lib/actions/pluggy";
import { loadPluggyBankReview } from "@/lib/actions/pluggy-sync";
import { CsvError, inspectStatementCsv, type CsvInspection, type CsvOptions } from "@/lib/statement-csv";
import { isOfxStatement, OfxError, parseStatementOfx } from "@/lib/statement-ofx";
import {
  MAX_STATEMENT_BYTES,
  type ImportDecision,
  type ImportPreview,
  type ImportResult,
} from "@/lib/statement-import-types";
import { btn, btnAccent, iconBtn } from "@/lib/ui";
import { ImportError, ImportField, ImportFile, ImportSelect } from "./ImportFields";
import { ImportMapping } from "./ImportMapping";
import { PluggySetup, PluggySource } from "./PluggySource";
import type { PluggyMode } from "@/lib/pluggy/config";
import {
  chosenImportDescription,
  hasSelectedPendingTransfer,
  initialChoices,
  pendingReviews,
  ReviewRows,
  type ImportAccount,
  type ImportCategory,
  type ReviewChoice,
  type ReviewFilter,
} from "./ImportReview";

const buttonState = " disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-accent";

interface Props {
  accounts: ImportAccount[];
  categories: ImportCategory[];
  initialAccountId?: string;
  initialSource?: "csv" | "pluggy";
  initialPluggyAccountId?: string;
  initialPluggyFrom?: string;
  pluggyReviewLinkId?: string;
  ai?: boolean;
  pluggy?: PluggyMode;
  onClose: () => void;
  getReturnFocus?: () => HTMLElement | null;
  doneLabel?: string;
}

type SelectedFile = {
  file: File;
  bytes: Uint8Array;
  inspection: CsvInspection;
  pluggySourceProof?: string;
  ofx?: { count: number; account: string | null } | null;
};

const unknownHeader: CsvInspection = { delimiter: ",", headerRow: 1, headers: [], mapping: {}, profile: "custom" };

function statementForm(selected: SelectedFile, accountId: string, options: CsvOptions, pluggyReviewLinkId?: string) {
  const data = new FormData();
  data.set("file", selected.file);
  data.set("accountId", accountId);
  data.set("options", JSON.stringify(options));
  if (pluggyReviewLinkId) data.set("pluggyReviewLinkId", pluggyReviewLinkId);
  if (selected.pluggySourceProof) data.set("pluggySourceProof", selected.pluggySourceProof);
  return data;
}

async function pluggyFile(csv: string, pluggySourceProof?: string): Promise<SelectedFile> {
  const file = new File([csv], "meu-pluggy.csv", { type: "text/csv" });
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { file, bytes, inspection: inspectStatementCsv(bytes), pluggySourceProof };
}

export function StatementImport({
  accounts,
  categories,
  initialAccountId,
  initialSource,
  initialPluggyAccountId,
  initialPluggyFrom,
  pluggyReviewLinkId,
  ai = false,
  pluggy = "off",
  onClose,
  getReturnFocus,
  doneLabel,
}: Props) {
  const t = useTranslations("statementImport");
  const tc = useTranslations("common");
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [editingFile, setEditingFile] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [accountId, setAccountId] = useState(
    () => accounts.find(({ id }) => id === initialAccountId)?.id ?? (accounts.length === 1 ? accounts[0].id : ""),
  );
  const [selected, setSelected] = useState<SelectedFile | null>(null);
  const [source, setSource] = useState<"file" | "pluggy">(
    initialSource !== "csv" &&
      (pluggyReviewLinkId || (pluggy !== "off" && (initialSource === "pluggy" || pluggy === "ready")))
      ? "pluggy"
      : "file",
  );
  const [pluggyAccountId, setPluggyAccountId] = useState("");
  const [options, setOptions] = useState<CsvOptions>({});
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [choices, setChoices] = useState<Record<number, ReviewChoice>>({});
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");
  const [renameMatched, setRenameMatched] = useState(false);
  const [keepPreviousName, setKeepPreviousName] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewAttempt, setReviewAttempt] = useState(0);
  const account = accounts.find(({ id }) => id === accountId);

  function csvProblem(problem: unknown, fallback: string) {
    return problem instanceof CsvError ? t(`errors.csv.${problem.code}`) : fallback;
  }

  const step = result ? 3 : summaryOpen ? 2 : preview && !editingFile ? 1 : 0;
  const totals = preview ? summarizeImport(preview, choices) : null;
  const canRename = Boolean(totals?.nameChanges.size);
  const canSave =
    totals && (Boolean(pluggyReviewLinkId) || totals.imported + totals.matched > 0 || (canRename && renameMatched));
  const unreviewed = preview ? pendingReviews(preview.rows, choices).length : 0;
  const pendingTransfers =
    summaryOpen && preview
      ? preview.rows.filter((row) => hasSelectedPendingTransfer(row, choices[row.line])).length
      : 0;

  function changeChoice(line: number, change: Partial<ReviewChoice>) {
    setError(null);
    const split = preview?.rows.find((row) => row.line === line)?.split;
    setChoices((current) => {
      const next = { ...current, [line]: { ...current[line], ...change } };
      if (!split) return next;
      if (next[line].action === "split") {
        for (const other of split.lines) {
          next[other] = {
            ...next[other],
            action: "split",
            transactionId: split.transactionId,
            divide: next[line].divide,
            reviewed: true,
            transfer: false,
            transferAccountId: undefined,
            counterpartTransactionId: undefined,
          };
        }
      } else if (current[line].action === "split") {
        for (const other of split.lines) {
          if (other !== line)
            next[other] = { ...next[other], action: "skip", transactionId: undefined, reviewed: false };
        }
      }
      return next;
    });
  }

  function openSummary() {
    if (unreviewed) {
      setReviewFilter("review");
      body.current?.scrollTo(0, 0);
      return;
    }
    setSummaryOpen(true);
  }

  useLayoutEffect(() => {
    const element = dialog.current;
    const overflow = document.body.style.overflow;
    const gutter = document.documentElement.style.scrollbarGutter;
    if (window.innerWidth > document.documentElement.clientWidth) {
      document.documentElement.style.scrollbarGutter = "stable";
    }
    document.body.style.overflow = "hidden";
    element?.showModal();
    return () => {
      element?.close();
      document.body.style.overflow = overflow;
      document.documentElement.style.scrollbarGutter = gutter;
      requestAnimationFrame(() => {
        if (!element?.isConnected) {
          const target = getReturnFocus?.() ?? document.querySelector<HTMLButtonElement>("[data-import-trigger]");
          target?.focus({ preventScroll: true });
        }
      });
    };
  }, [getReturnFocus]);

  useEffect(() => {
    body.current?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [step, discard]);

  function requestClose() {
    if (pending) return;
    if (preview && !result) setDiscard(true);
    else onClose();
  }

  const showPreview = useCallback((data: ImportPreview) => {
    setRenameMatched(false);
    setKeepPreviousName(false);
    setChoices(initialChoices(data.rows));
    setReviewFilter("all");
    setEditingFile(false);
    setPreview(data);
  }, []);

  useEffect(() => {
    if (!pluggyReviewLinkId) return;
    let active = true;
    const load = async () => {
      try {
        const response = await loadPluggyBankReview(pluggyReviewLinkId);
        if (!active) return;
        if (!response.ok) {
          setError(response.error);
          return;
        }
        if (!response.data.count) {
          setError(t("pluggy.noReviewEntries"));
          return;
        }
        const file = await pluggyFile(response.data.csv);
        const next = await previewStatementImport(statementForm(file, response.data.accountId, {}, pluggyReviewLinkId));
        if (!active) return;
        if (!next.ok) {
          setError(next.error);
          return;
        }
        setSelected(file);
        setAccountId(response.data.accountId);
        showPreview(next.data);
      } catch {
        if (active) setError(t("errors.preview"));
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [pluggyReviewLinkId, reviewAttempt, showPreview, t]);

  async function pickFile(file: File) {
    setError(null);
    setPreview(null);
    setSelected(null);
    setOptions({});
    if (!/\.(csv|ofx|qfx)$/i.test(file.name) || !file.size || file.size > MAX_STATEMENT_BYTES) {
      setError(t("errors.pickFile", { size: MAX_STATEMENT_BYTES / 1024 }));
      return;
    }
    setPending(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (isOfxStatement(bytes) || /\.(ofx|qfx)$/i.test(file.name)) {
        try {
          const statement = parseStatementOfx(bytes);
          setSelected({
            file,
            bytes,
            inspection: unknownHeader,
            ofx: { count: statement.rows.length + statement.issues.length, account: statement.account.accountId },
          });
        } catch (problem) {
          setSelected({ file, bytes, inspection: unknownHeader, ofx: null });
          setError(problem instanceof OfxError ? t(`errors.ofx.${problem.code}`) : t("errors.readFile"));
        }
        return;
      }
      try {
        setSelected({ file, bytes, inspection: inspectStatementCsv(bytes) });
      } catch {
        setSelected({ file, bytes, inspection: unknownHeader });
        setError(t("errors.headerNotDetected"));
      }
    } catch {
      setError(t("errors.readFile"));
    } finally {
      setPending(false);
    }
  }

  function changeStructure(delimiter: CsvInspection["delimiter"], headerRow?: number) {
    if (!selected) return false;
    setPreview(null);
    setError(null);
    try {
      const inspection = inspectStatementCsv(selected.bytes, delimiter, headerRow);
      setSelected({ ...selected, inspection });
      setOptions({ ...options, delimiter, headerRow, mapping: undefined });
      return true;
    } catch (problem) {
      if (delimiter !== selected.inspection.delimiter) {
        setSelected({ ...selected, inspection: { ...unknownHeader, delimiter } });
        setOptions({ ...options, delimiter, headerRow: undefined, mapping: undefined });
      }
      setError(csvProblem(problem, t("errors.checkStructure")));
      return false;
    }
  }

  function submission() {
    if (!selected || !account) throw new Error(t("errors.chooseFileAndAccount"));
    return statementForm(selected, account.id, options, pluggyReviewLinkId);
  }

  async function buildPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !account) return;
    if (preview) {
      setEditingFile(false);
      return;
    }
    const inputs = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      let data: FormData;
      if (source === "pluggy") {
        const fetched = await fetchPluggyStatement({
          accountId: pluggyAccountId,
          from: String(inputs.get("pluggy-from") ?? ""),
          to: String(inputs.get("pluggy-to") ?? ""),
        });
        if (!fetched.ok || !fetched.data.count) {
          setError(fetched.ok ? t("pluggy.noEntries") : fetched.error);
          return;
        }
        const file = await pluggyFile(fetched.data.csv, fetched.data.sourceProof);
        setSelected(file);
        data = statementForm(file, account.id, {});
      } else {
        data = submission();
      }
      const response = await previewStatementImport(data);
      if (!response.ok) {
        setError(response.error);
        return;
      }
      showPreview(response.data);
    } catch {
      setError(t("errors.preview"));
    } finally {
      setPending(false);
    }
  }

  async function confirm() {
    if (!preview || pending) return;
    setError(null);
    const decisions: ImportDecision[] = [];
    for (const row of preview.rows) {
      const choice = choices[row.line];
      const description = chosenImportDescription(row, choice).trim();
      if (row.existingId || choice.action === "skip") continue;
      if (choice.transfer && !choice.transferAccountId) {
        setSummaryOpen(false);
        setError(t("errors.transferAccount", { line: row.line }));
        return;
      }
      if ((choice.action === "match" || choice.action === "split") && !choice.transactionId) {
        setSummaryOpen(false);
        setError(t("errors.existingEntry", { line: row.line }));
        return;
      }
      if (choice.action === "import" && !description) {
        setSummaryOpen(false);
        setError(t("errors.description", { line: row.line }));
        return;
      }
      decisions.push({
        line: row.line,
        action: choice.action === "split" ? "split" : choice.action,
        transactionId: choice.action === "match" || choice.action === "split" ? choice.transactionId : undefined,
        divide: choice.action === "split" ? choice.divide : undefined,
        description: choice.action === "import" ? description : undefined,
        categoryId: choice.action === "import" && !choice.transfer ? choice.categoryId : undefined,
        merchantId: choice.action === "import" && !choice.transfer ? choice.merchantId : undefined,
        transferAccountId: choice.transfer ? choice.transferAccountId : undefined,
        counterpartTransactionId: choice.transfer ? choice.counterpartTransactionId : undefined,
        confirmPendingTransfer: hasSelectedPendingTransfer(row, choice) ? row.pendingTransferExternalId : undefined,
      });
    }
    if (!canSave) return;
    setPending(true);
    try {
      const data = submission();
      if (canRename && renameMatched) {
        data.set("renameMatched", "true");
        data.set(
          "recognizedNames",
          JSON.stringify(
            preview.rows
              .filter((row) => row.existingId)
              .map((row) => ({ line: row.line, transactionId: row.existingId })),
          ),
        );
        if (keepPreviousName) data.set("keepPreviousName", "true");
      }
      data.set("decisions", JSON.stringify(decisions));
      const response = await commitStatementImport(data);
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setResult(response.data);
    } catch {
      setError(t("errors.commit"));
    } finally {
      setPending(false);
    }
  }

  const titles = [t("titles.file"), t("titles.review"), t("titles.balance"), t("titles.done")];
  const steps = [t("steps.source"), t("steps.entries"), t("steps.balance")];
  const wide = step === 1 && !discard;
  const action = btnAccent + buttonState + " min-h-11 justify-center !text-[15px]";
  const secondary = btn + buttonState + " min-h-11 justify-center !text-[15px]";
  const showSourceForm = !pluggyReviewLinkId && accounts.length > 0;
  const canPreview =
    source === "pluggy"
      ? pluggy === "ready" && !!pluggyAccountId
      : selected?.ofx !== undefined
        ? !!selected.ofx
        : !!selected?.inspection.headers.length;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="import-title"
      onCancel={(event) => {
        event.preventDefault();
        if (discard) setDiscard(false);
        else requestClose();
      }}
      className={`fixed inset-0 m-auto w-full max-w-full overflow-hidden border-border bg-surface text-text shadow-popover backdrop:bg-black/45 max-sm:max-h-dvh sm:max-h-[92dvh] sm:rounded-card sm:border ${step === 0 && !discard ? "max-sm:top-auto max-sm:rounded-t-card" : "max-sm:h-dvh"} ${wide ? "sm:w-[min(76rem,96vw)]" : step === 2 && !discard ? "sm:w-[min(50rem,94vw)]" : "sm:w-[min(38rem,94vw)]"}`}
    >
      <div className="flex max-h-dvh min-w-0 flex-col max-sm:h-full sm:max-h-[92dvh]">
        <header className="shrink-0 border-b border-border px-4 py-4 sm:px-7 sm:py-5">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-field bg-accent-soft text-accent-soft-text"
            >
              <Icon name={discard ? "help" : step === 3 ? "check" : "list"} size={23} />
            </span>
            <h2
              id="import-title"
              ref={heading}
              tabIndex={-1}
              className="min-w-0 flex-1 text-[22px] leading-tight font-bold tracking-tight outline-none sm:text-2xl"
            >
              {discard ? t("discard.title") : titles[pluggyReviewLinkId && step === 0 ? 1 : step]}
            </h2>
            <button
              type="button"
              aria-label={t("closeWindow")}
              className={iconBtn + " size-11 focus-visible:ring-2 focus-visible:ring-accent"}
              disabled={pending}
              onClick={() => (discard ? setDiscard(false) : requestClose())}
            >
              <Icon name="close" />
            </button>
          </div>
          {!discard && !result && accounts.length > 0 && (!pluggyReviewLinkId || step > 0) && (
            <ol aria-label={t("steps.ariaLabel")} className="mt-4 flex flex-wrap items-center gap-2 sm:gap-3">
              {steps.map((label, i) => (
                <li
                  key={label}
                  aria-current={step === i ? "step" : undefined}
                  className="flex items-center gap-1 text-sm sm:gap-2"
                >
                  {i > 0 && (
                    <span aria-hidden="true" className="hidden h-px w-3 bg-border-strong min-[380px]:block sm:w-7" />
                  )}
                  <span
                    className={`grid size-6 place-items-center rounded-full text-xs font-bold ${i === step ? "bg-accent text-accent-text" : i < step ? "bg-accent-soft text-accent-soft-text" : "bg-surface-2 text-muted"}`}
                  >
                    {i < step ? <Icon name="check" size={14} /> : i + 1}
                  </span>
                  <span className={i === step ? "font-bold" : "text-muted"}>{label}</span>
                </li>
              ))}
            </ol>
          )}
        </header>
        <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-7 sm:py-6">
          {discard ? (
            <p>{t(pluggyReviewLinkId ? "discard.linkedDescription" : "discard.description")}</p>
          ) : result && account ? (
            <ImportComplete result={result} account={account} />
          ) : preview && account && !editingFile ? (
            summaryOpen ? (
              <>
                <ImportSummary account={account} accounts={accounts} preview={preview} choices={choices} />
                {pendingTransfers > 0 && (
                  <p className="mt-4 rounded-field border border-accent/30 bg-accent-soft px-4 py-3 text-sm text-accent-soft-text">
                    {t("summary.pendingTransfers", { count: pendingTransfers })}
                  </p>
                )}
                {totals && (
                  <ImportNameOptions
                    changes={totals.nameChanges}
                    rename={renameMatched}
                    keepPrevious={keepPreviousName}
                    disabled={pending}
                    onRename={(checked) => {
                      setRenameMatched(checked);
                      if (!checked) setKeepPreviousName(false);
                    }}
                    onKeepPrevious={setKeepPreviousName}
                  />
                )}
              </>
            ) : (
              <div className="grid min-w-0 gap-4">
                {preview.issues.length > 0 && <ImportIssues issues={preview.issues} />}
                {error && <ImportError>{error}</ImportError>}
                <ReviewRows
                  accountName={account.name}
                  rows={preview.rows}
                  choices={choices}
                  categories={categories}
                  accounts={accounts.filter(({ id }) => id !== account.id)}
                  disabled={pending}
                  filter={reviewFilter}
                  onFilter={setReviewFilter}
                  onChange={changeChoice}
                  ai={ai}
                />
              </div>
            )
          ) : pluggyReviewLinkId ? (
            <div className="grid justify-items-start gap-3">
              {error ? (
                <>
                  <ImportError>{error}</ImportError>
                  <button
                    type="button"
                    className={secondary}
                    onClick={() => {
                      setError(null);
                      setReviewAttempt((value) => value + 1);
                    }}
                  >
                    {t("pluggy.retry")}
                  </button>
                </>
              ) : (
                <p role="status" className="text-sm text-muted">
                  {t("pluggy.loadingReview")}
                </p>
              )}
            </div>
          ) : showSourceForm ? (
            <form id="statement-file" onSubmit={buildPreview} className="grid gap-5">
              {pluggy !== "off" && (
                <fieldset disabled={pending} className="grid grid-cols-2 gap-2">
                  <legend className="sr-only">{t("source.ariaLabel")}</legend>
                  {(["pluggy", "file"] as const).map((item) => (
                    <label
                      key={item}
                      className={`relative flex min-w-0 cursor-pointer items-center gap-2.5 rounded-field border p-3 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-accent ${
                        source === item
                          ? "border-accent/50 bg-accent-soft text-accent-soft-text"
                          : "border-border bg-surface text-muted hover:bg-surface-2 hover:text-text"
                      }`}
                    >
                      <input
                        type="radio"
                        name="statement-source"
                        value={item}
                        className="sr-only"
                        checked={source === item}
                        onChange={() => {
                          setSource(item);
                          setSelected(null);
                          setPreview(null);
                          setOptions({});
                          setError(null);
                          setPluggyAccountId("");
                        }}
                      />
                      <span className="shrink-0">
                        <Icon name={item === "pluggy" ? "plug" : "list"} size={18} />
                      </span>
                      <span>{item === "pluggy" ? t("source.pluggy") : t("source.file")}</span>
                    </label>
                  ))}
                </fieldset>
              )}
              {source === "pluggy" &&
                (pluggy === "ready" ? (
                  <PluggySource
                    accountId={pluggyAccountId}
                    onAccountChange={setPluggyAccountId}
                    initialAccountId={initialPluggyAccountId}
                    initialFrom={initialPluggyFrom}
                    disabled={pending}
                  />
                ) : (
                  <PluggySetup />
                ))}
              {(source === "file" || pluggy === "ready") && (
                <ImportField label={source === "pluggy" ? t("fields.saveToAccount") : t("fields.statementAccount")}>
                  <ImportSelect
                    value={accountId}
                    onValueChange={(value) => {
                      setAccountId(value);
                      setPreview(null);
                    }}
                    required
                    disabled={pending}
                    placeholder={t("fields.selectAccount")}
                    options={accounts.map(({ id, name, bank }) => ({ value: id, label: `${name} · ${bank}` }))}
                  />
                </ImportField>
              )}
              {source === "file" && <ImportFile file={selected?.file ?? null} onPick={pickFile} disabled={pending} />}
              {selected?.ofx && source === "file" && (
                <p className="text-sm text-muted">
                  {t("fileFormat")} <strong className="ml-1 text-text">{t("profiles.ofx")}</strong>
                  <span aria-hidden="true"> · </span>
                  {selected.ofx.account
                    ? t("ofxSummaryAccount", { count: selected.ofx.count, account: selected.ofx.account })
                    : t("ofxSummary", { count: selected.ofx.count })}
                </p>
              )}
              {selected && selected.ofx === undefined && source === "file" && (
                <div className="grid gap-3">
                  {!!selected.inspection.headers.length && (
                    <p className="text-sm text-muted">
                      {t("fileFormat")}{" "}
                      <strong className="ml-1 text-text">{t(`profiles.${selected.inspection.profile}`)}</strong>
                    </p>
                  )}
                  <fieldset disabled={pending}>
                    <ImportMapping
                      inspection={selected.inspection}
                      options={options}
                      onChange={(changes) => {
                        setError(null);
                        setPreview(null);
                        setOptions({ ...options, ...changes });
                      }}
                      onStructure={changeStructure}
                    />
                  </fieldset>
                </div>
              )}
              {error && <ImportError>{error}</ImportError>}
            </form>
          ) : (
            <p>{t("noAccounts")}</p>
          )}
          {summaryOpen && !discard && error && <ImportError>{error}</ImportError>}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-surface-2 px-4 py-3 sm:gap-3 sm:px-7 sm:py-4">
          {discard ? (
            <>
              <button className={secondary} onClick={onClose}>
                {t("discard.confirm")}
              </button>
              <button className={action} onClick={() => setDiscard(false)}>
                {t("discard.continue")}
              </button>
            </>
          ) : result && account ? (
            <button className={action} onClick={onClose}>
              {doneLabel ?? t("backToStatement")}
            </button>
          ) : pluggyReviewLinkId && !preview ? (
            <button className={secondary} onClick={requestClose} disabled={pending}>
              {tc("actions.cancel")}
            </button>
          ) : !accounts.length ? (
            <Link href="/contas" className={action}>
              {t("goToAccounts")}
            </Link>
          ) : !preview || editingFile ? (
            <>
              <button className={secondary} onClick={requestClose} disabled={pending}>
                {tc("actions.cancel")}
              </button>
              {(source === "file" || pluggy === "ready") && (
                <button
                  form="statement-file"
                  type="submit"
                  className={action}
                  disabled={pending || !canPreview || !account}
                >
                  {source === "pluggy"
                    ? pending
                      ? t("pluggy.fetching")
                      : t("pluggy.fetch")
                    : pending
                      ? t("actions.reading")
                      : t("actions.review")}
                </button>
              )}
            </>
          ) : (
            <>
              {!summaryOpen && unreviewed > 0 ? (
                <p className="mr-auto text-sm font-semibold text-warn max-sm:w-full">
                  {t("footer.awaiting", { count: unreviewed })}
                </p>
              ) : (
                !summaryOpen &&
                totals && (
                  <p className="mr-auto text-sm text-muted max-sm:w-full">
                    {t("footer.projectedBalance")}{" "}
                    <span className="ml-1">
                      <Money value={(preview.balanceCents + totals.net) / 100} weight={700} />
                    </span>
                  </p>
                )
              )}
              {(!pluggyReviewLinkId || summaryOpen) && (
                <button
                  className={secondary}
                  disabled={pending}
                  onClick={() => {
                    setError(null);
                    if (summaryOpen) {
                      setSummaryOpen(false);
                    } else if (source === "pluggy") {
                      setSelected(null);
                      setPreview(null);
                    } else {
                      setEditingFile(true);
                    }
                  }}
                >
                  {tc("actions.back")}
                </button>
              )}
              {summaryOpen && canSave ? (
                <button className={action} disabled={pending} onClick={confirm}>
                  {pending ? tc("actions.saving") : t("actions.confirm")}
                </button>
              ) : !summaryOpen && (canSave || canRename || unreviewed > 0) ? (
                <button className={action} onClick={openSummary}>
                  {t("actions.checkBalance")} <Icon name="chevron" size={15} />
                </button>
              ) : (
                <button className={action} onClick={onClose}>
                  {summaryOpen ? t("actions.finishUnchanged") : t("actions.closeReview")}
                </button>
              )}
            </>
          )}
        </footer>
      </div>
    </dialog>
  );
}

function ImportIssues({ issues }: { issues: ImportPreview["issues"] }) {
  const t = useTranslations("statementImport.issues");
  return (
    <details className="rounded-field border border-neg/20 bg-neg-soft text-neg">
      <summary className="cursor-pointer rounded-field px-3.5 py-2.5 text-sm font-bold outline-none focus-visible:ring-2 focus-visible:ring-neg">
        {t("summary", { count: issues.length })}
      </summary>
      <ul className="max-h-56 space-y-1.5 overflow-auto border-t border-neg/20 px-3.5 py-2.5 text-xs">
        {issues.map(({ line, code }, index) => (
          <li key={line + "-" + index}>
            {t("line", { line })} · {t(`codes.${code}`)}
          </li>
        ))}
      </ul>
    </details>
  );
}
