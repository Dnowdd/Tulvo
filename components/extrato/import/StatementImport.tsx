"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { ImportComplete, ImportNameOptions, ImportSummary, summarizeImport } from "./ImportSummary";
import { commitStatementImport, previewStatementImport } from "@/lib/actions/statement-import";
import { inspectStatementCsv, type CsvInspection, type CsvOptions } from "@/lib/statement-csv";
import {
  MAX_STATEMENT_BYTES,
  type ImportDecision,
  type ImportPreview,
  type ImportResult,
} from "@/lib/statement-import-types";
import { btn, btnAccent, iconBtn } from "@/lib/ui";
import { ImportError, ImportField, ImportFile, ImportSelect } from "./ImportFields";
import { ImportMapping } from "./ImportMapping";
import { PluggySource } from "./PluggySource";
import type { PluggyMode } from "@/lib/pluggy/config";
import {
  initialChoices,
  pendingReviews,
  ReviewRows,
  type ImportAccount,
  type ImportCategory,
  type ReviewChoice,
  type ReviewFilter,
} from "./ImportReview";

const profileName: Record<CsvInspection["profile"], string> = {
  santander: "Santander",
  nubank: "Nubank",
  custom: "CSV personalizado",
};

const buttonState = " disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-accent";

interface Props {
  accounts: ImportAccount[];
  categories: ImportCategory[];
  initialAccountId?: string;
  ai?: boolean;
  pluggy?: PluggyMode;
  onClose: () => void;
}

type SelectedFile = { file: File; bytes: Uint8Array; inspection: CsvInspection };

const unknownHeader: CsvInspection = { delimiter: ",", headerRow: 1, headers: [], mapping: {}, profile: "custom" };

export function StatementImport({
  accounts,
  categories,
  initialAccountId,
  ai = false,
  pluggy = "off",
  onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [editingFile, setEditingFile] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [accountId, setAccountId] = useState(initialAccountId ?? (accounts.length === 1 ? accounts[0].id : ""));
  const [selected, setSelected] = useState<SelectedFile | null>(null);
  const [source, setSource] = useState<"file" | "pluggy">(pluggy === "ready" ? "pluggy" : "file");
  const [options, setOptions] = useState<CsvOptions>({});
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [choices, setChoices] = useState<Record<number, ReviewChoice>>({});
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");
  const [renameMatched, setRenameMatched] = useState(false);
  const [keepPreviousName, setKeepPreviousName] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const account = accounts.find(({ id }) => id === accountId);

  const step = result ? 3 : summaryOpen ? 2 : preview && !editingFile ? 1 : 0;
  const totals = preview ? summarizeImport(preview, choices) : null;
  const canRename = Boolean(totals?.nameChanges.size);
  const canSave = totals && (totals.imported + totals.matched > 0 || (canRename && renameMatched));
  const unreviewed = preview ? pendingReviews(preview.rows, choices).length : 0;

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

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      element?.close();
      document.body.style.overflow = overflow;
      requestAnimationFrame(() => {
        if (!element?.isConnected) document.querySelector<HTMLButtonElement>("[data-import-trigger]")?.focus();
      });
    };
  }, []);

  useEffect(() => {
    body.current?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [step, discard]);

  function requestClose() {
    if (pending) return;
    if (preview && !result) setDiscard(true);
    else onClose();
  }

  async function pickFile(file: File) {
    setError(null);
    setPreview(null);
    setSelected(null);
    setOptions({});
    if (!/\.csv$/i.test(file.name) || !file.size || file.size > MAX_STATEMENT_BYTES) {
      setError("Escolha um arquivo .csv de até " + MAX_STATEMENT_BYTES / 1024 + " KB.");
      return;
    }
    setPending(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      try {
        setSelected({ file, bytes, inspection: inspectStatementCsv(bytes) });
      } catch {
        setSelected({ file, bytes, inspection: unknownHeader });
        setError(
          "Não foi possível detectar o cabeçalho. Abra Mapear colunas do CSV para escolher o separador e a linha do cabeçalho.",
        );
      }
    } catch {
      setError("Não foi possível ler este CSV.");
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
      setError(problem instanceof Error ? problem.message : "Confira o separador e a linha do cabeçalho.");
      return false;
    }
  }

  function submission() {
    if (!selected || !account) throw new Error("Escolha o arquivo CSV e a conta do extrato.");
    const data = new FormData();
    data.set("file", selected.file);
    data.set("accountId", account.id);
    data.set("options", JSON.stringify(options));
    return data;
  }

  async function buildPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (preview) {
      setEditingFile(false);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const response = await previewStatementImport(submission());
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setRenameMatched(false);
      setKeepPreviousName(false);
      setChoices(initialChoices(response.data.rows));
      setReviewFilter("all");
      setEditingFile(false);
      setPreview(response.data);
    } catch {
      setError("Não foi possível preparar a prévia. Tente abrir o CSV novamente.");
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
      if (row.existingId || choice.action === "skip") continue;
      if (choice.transfer && !choice.transferAccountId) {
        setSummaryOpen(false);
        setError("Escolha a outra conta da transferência na linha " + row.line + ".");
        return;
      }
      if ((choice.action === "match" || choice.action === "split") && !choice.transactionId) {
        setSummaryOpen(false);
        setError("Escolha um lançamento existente para a linha " + row.line + ".");
        return;
      }
      if (choice.action === "import" && !choice.description.trim()) {
        setSummaryOpen(false);
        setError("Preencha a descrição na linha " + row.line + ".");
        return;
      }
      decisions.push({
        line: row.line,
        action: choice.action === "split" ? "split" : choice.action,
        transactionId: choice.action === "match" || choice.action === "split" ? choice.transactionId : undefined,
        divide: choice.action === "split" ? choice.divide : undefined,
        description: choice.action === "import" ? choice.description.trim() : undefined,
        categoryId: choice.action === "import" && !choice.transfer ? choice.categoryId || undefined : undefined,
        transferAccountId: choice.transfer ? choice.transferAccountId : undefined,
        counterpartTransactionId: choice.transfer ? choice.counterpartTransactionId : undefined,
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
      setError("Não foi possível confirmar a importação. Tente novamente.");
    } finally {
      setPending(false);
    }
  }

  const titles = ["Importar extrato", "Conferir lançamentos", "Conferir o saldo", "Importação concluída"];
  const steps = ["Arquivo", "Lançamentos", "Saldo"];
  const wide = step === 1 && !discard;
  const action = btnAccent + buttonState + " min-h-11 justify-center !text-[15px]";
  const secondary = btn + buttonState + " min-h-11 justify-center !text-[15px]";

  return (
    <dialog
      ref={dialog}
      aria-labelledby="import-title"
      onCancel={(event) => {
        event.preventDefault();
        if (discard) setDiscard(false);
        else requestClose();
      }}
      className={`fixed inset-0 m-auto w-full max-w-full overflow-hidden border-border bg-surface text-text shadow-popover backdrop:bg-black/50 backdrop:backdrop-blur-[2px] max-sm:h-dvh max-sm:max-h-dvh sm:max-h-[92dvh] sm:rounded-card sm:border ${wide ? "sm:w-[min(76rem,96vw)]" : step === 2 && !discard ? "sm:w-[min(50rem,94vw)]" : "sm:w-[min(38rem,94vw)]"}`}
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
              {discard ? "Sair da importação?" : titles[step]}
            </h2>
            <button
              type="button"
              aria-label="Fechar janela"
              className={iconBtn + " size-11 focus-visible:ring-2 focus-visible:ring-accent"}
              disabled={pending}
              onClick={() => (discard ? setDiscard(false) : requestClose())}
            >
              <Icon name="close" />
            </button>
          </div>
          {!discard && !result && accounts.length > 0 && (
            <ol aria-label="Etapas da importação" className="mt-4 flex flex-wrap items-center gap-2 sm:gap-3">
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
            <p>As escolhas feitas nesta revisão serão descartadas. Você poderá abrir o arquivo novamente.</p>
          ) : result && account ? (
            <ImportComplete result={result} account={account} />
          ) : preview && account && !editingFile ? (
            summaryOpen ? (
              <>
                <ImportSummary account={account} accounts={accounts} preview={preview} choices={choices} />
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
          ) : accounts.length ? (
            <form id="statement-file" onSubmit={buildPreview} className="grid gap-5">
              <p className="text-base leading-relaxed text-muted">
                {source === "pluggy"
                  ? "Escolha a conta do app e o período. Os lançamentos vêm do seu banco pelo Meu Pluggy, e você confere tudo antes de salvar."
                  : "Escolha a conta e o arquivo que você baixou do banco. Você vai conferir os lançamentos antes de salvar."}
              </p>
              <ImportField label={source === "pluggy" ? "Salvar na conta" : "Conta do extrato"}>
                <ImportSelect
                  value={accountId}
                  onValueChange={(value) => {
                    setAccountId(value);
                    setPreview(null);
                  }}
                  required
                  disabled={pending}
                  placeholder="Selecione uma conta"
                  options={accounts.map(({ id, name, bank }) => ({ value: id, label: `${name} · ${bank}` }))}
                />
              </ImportField>
              {pluggy !== "off" && (
                <div
                  role="tablist"
                  aria-label="Origem dos lançamentos"
                  className="grid grid-cols-2 gap-1 rounded-field border border-border bg-surface-2 p-1"
                >
                  {(["pluggy", "file"] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      role="tab"
                      aria-selected={source === item}
                      disabled={pending}
                      className={`h-9.5 cursor-pointer rounded-[calc(var(--radius-sm)-4px)] text-[13.5px] font-semibold transition ${
                        source === item
                          ? "bg-surface text-text shadow-card"
                          : "bg-transparent text-muted hover:text-text"
                      }`}
                      onClick={() => {
                        setSource(item);
                        setSelected(null);
                        setPreview(null);
                        setOptions({});
                        setError(null);
                      }}
                    >
                      {item === "pluggy" ? "Meu Pluggy" : "Arquivo CSV"}
                    </button>
                  ))}
                </div>
              )}
              {source === "pluggy" && pluggy !== "off" ? (
                <PluggySource ready={pluggy === "ready"} disabled={pending} onFetched={pickFile} />
              ) : (
                <ImportFile file={selected?.file ?? null} onPick={pickFile} disabled={pending} />
              )}
              {selected && source === "file" && (
                <div className="grid gap-3">
                  {!!selected.inspection.headers.length && (
                    <p className="text-sm text-muted">
                      Formato do arquivo{" "}
                      <strong className="ml-1 text-text">{profileName[selected.inspection.profile]}</strong>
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
            <p>Cadastre uma conta bancária para escolher onde os lançamentos serão salvos.</p>
          )}
          {summaryOpen && !discard && error && <ImportError>{error}</ImportError>}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-surface-2 px-4 py-3 sm:gap-3 sm:px-7 sm:py-4">
          {discard ? (
            <>
              <button className={secondary} onClick={onClose}>
                Descartar e sair
              </button>
              <button className={action} onClick={() => setDiscard(false)}>
                Continuar revisão
              </button>
            </>
          ) : result && account ? (
            <button className={action} onClick={onClose}>
              Voltar ao extrato
            </button>
          ) : !accounts.length ? (
            <Link href="/contas" className={action}>
              Ir para contas
            </Link>
          ) : !preview || editingFile ? (
            <>
              <button className={secondary} onClick={requestClose} disabled={pending}>
                Cancelar
              </button>
              <button
                form="statement-file"
                type="submit"
                className={action}
                disabled={pending || !selected?.inspection.headers.length || !account}
              >
                {pending ? "Lendo arquivo…" : "Conferir lançamentos"}
              </button>
            </>
          ) : (
            <>
              {!summaryOpen && unreviewed > 0 ? (
                <p className="mr-auto text-sm font-semibold text-warn max-sm:w-full">
                  {unreviewed === 1 ? "1 linha aguardando decisão" : unreviewed + " linhas aguardando decisão"}
                </p>
              ) : (
                !summaryOpen &&
                totals && (
                  <p className="mr-auto text-sm text-muted max-sm:w-full">
                    Saldo previsto{" "}
                    <span className="ml-1">
                      <Money value={(preview.balanceCents + totals.net) / 100} weight={700} />
                    </span>
                  </p>
                )
              )}
              <button
                className={secondary}
                disabled={pending}
                onClick={() => {
                  setError(null);
                  if (summaryOpen) setSummaryOpen(false);
                  else setEditingFile(true);
                }}
              >
                Voltar
              </button>
              {summaryOpen && canSave ? (
                <button className={action} disabled={pending} onClick={confirm}>
                  {pending ? "Salvando…" : "Confirmar importação"}
                </button>
              ) : !summaryOpen && (canSave || canRename || unreviewed > 0) ? (
                <button className={action} onClick={openSummary}>
                  Conferir saldo <Icon name="chevron" size={15} />
                </button>
              ) : (
                <button className={action} onClick={onClose}>
                  {summaryOpen ? "Concluir sem alterações" : "Fechar revisão"}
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
  return (
    <details className="rounded-field border border-neg/20 bg-neg-soft text-neg">
      <summary className="cursor-pointer rounded-field px-3.5 py-2.5 text-sm font-bold outline-none focus-visible:ring-2 focus-visible:ring-neg">
        {issues.length} {issues.length === 1 ? "linha precisa de atenção" : "linhas precisam de atenção"}
      </summary>
      <ul className="max-h-56 space-y-1.5 overflow-auto border-t border-neg/20 px-3.5 py-2.5 text-xs">
        {issues.map(({ line, message }, index) => (
          <li key={line + "-" + index}>
            Linha {line} · {message}
          </li>
        ))}
      </ul>
    </details>
  );
}
