import { useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { statementDescription, type ImportPreview, type ImportResult } from "@/lib/statement-import-types";
import type { ImportAccount, ReviewChoice } from "./ImportReview";

export function summarizeImport(preview: ImportPreview, choices: Record<number, ReviewChoice>) {
  const nameChanges = new Map<string, { before: string; after: string }>();
  const changes = new Map<string, number>();
  let net = 0;
  let imported = 0;
  let matched = 0;
  let recorded = 0;
  let skipped = 0;
  for (const row of preview.rows) {
    const choice = choices[row.line];
    const targetId = row.existingId ?? (choice.action === "match" ? choice.transactionId : undefined);
    if (targetId) {
      const before = row.existingId
        ? row.existingDescription
        : row.candidates.find(({ id }) => id === targetId)?.description;
      const after = statementDescription(row);
      if (before != null && before !== after) nameChanges.set(targetId, { before, after });
    }
    if (row.existingId) {
      recorded++;
      continue;
    }
    if (choice.action === "skip") {
      skipped++;
      continue;
    }
    if (choice.action === "import") {
      imported++;
      net += row.amountCents;
    } else {
      matched++;
    }
    if (choice.transfer && choice.transferAccountId && !choice.counterpartTransactionId) {
      const id = choice.transferAccountId;
      changes.set(id, (changes.get(id) ?? 0) - row.amountCents);
    }
  }
  return { net, imported, matched, recorded, skipped, changes, nameChanges };
}

function BalanceLine({ label, cents, total = false }: { label: string; cents: number; total?: boolean }) {
  return (
    <div
      className={`flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 ${total ? "border-t border-border pt-3" : ""}`}
    >
      <dt className={total ? "font-bold text-text" : "text-muted"}>{label}</dt>
      <dd className="ml-auto">
        <Money value={cents / 100} size={total ? 23 : 16} weight={total ? 750 : 600} dimOpacity={0.85} />
      </dd>
    </div>
  );
}

function DecisionCounts({ counts }: { counts: { label: string; count: number }[] }) {
  return (
    <dl className="divide-y divide-border">
      {counts.map(({ label, count }) => (
        <div key={label} className="flex items-baseline justify-between gap-4 py-2.5">
          <dt>{label}</dt>
          <dd className="font-bold tabular-nums">{count}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ImportSummary({
  account,
  accounts,
  preview,
  choices,
}: {
  account: ImportAccount;
  accounts: ImportAccount[];
  preview: ImportPreview;
  choices: Record<number, ReviewChoice>;
}) {
  const t = useTranslations("statementImport.summary");
  const { net, imported, matched, recorded, skipped, changes } = summarizeImport(preview, choices);
  return (
    <div className="grid min-w-0 items-start gap-6 text-base leading-normal text-text lg:grid-cols-[1.15fr_1fr]">
      <section aria-label={t("balanceAria")} className="min-w-0 space-y-4">
        <div className="rounded-card border border-border bg-surface-2 p-4 sm:p-5">
          <div className="mb-5 flex items-center gap-3">
            <span
              className="grid size-11 shrink-0 place-items-center rounded-field bg-accent-soft text-accent-soft-text"
              aria-hidden="true"
            >
              <Icon name="wallet" size={22} />
            </span>
            <div className="min-w-0">
              <h3 className="text-lg font-bold wrap-break-word">{account.name}</h3>
              {account.bank !== account.name && <p className="text-sm wrap-break-word text-muted">{account.bank}</p>}
            </div>
          </div>
          <dl className="space-y-3">
            <BalanceLine label={t("currentBalance")} cents={preview.balanceCents} />
            <BalanceLine label={t("newEntriesTotal")} cents={net} />
            <BalanceLine label={t("balanceAfter")} cents={preview.balanceCents + net} total />
          </dl>
        </div>
        {preview.closingBalanceCents !== null && (
          <dl className="px-1 text-sm">
            <BalanceLine label={t("csvClosingBalance")} cents={preview.closingBalanceCents} />
          </dl>
        )}
        {changes.size > 0 && (
          <div>
            <h3 className="mb-2 font-bold">{t("otherAccounts")}</h3>
            <dl className="space-y-2">
              {accounts
                .filter(({ id }) => changes.has(id))
                .map((other) => (
                  <BalanceLine
                    key={other.id}
                    label={other.name}
                    cents={Math.round(other.balance * 100) + (changes.get(other.id) ?? 0)}
                  />
                ))}
            </dl>
          </div>
        )}
      </section>
      <section aria-label={t("entriesAria")}>
        <h3 className="mb-1 text-lg font-bold">{t("fileEntries")}</h3>
        <DecisionCounts
          counts={[
            { label: t("counts.add"), count: imported },
            { label: t("counts.link"), count: matched },
            { label: t("counts.recorded"), count: recorded },
            { label: t("counts.skip"), count: skipped },
          ]}
        />
        {matched > 0 && <p className="mt-3 text-sm leading-relaxed text-muted">{t("linkNote")}</p>}
      </section>
    </div>
  );
}

export function ImportNameOptions({
  changes,
  rename,
  keepPrevious,
  disabled,
  onRename,
  onKeepPrevious,
}: {
  changes: Map<string, { before: string; after: string }>;
  rename: boolean;
  keepPrevious: boolean;
  disabled: boolean;
  onRename: (checked: boolean) => void;
  onKeepPrevious: (checked: boolean) => void;
}) {
  const t = useTranslations("statementImport.names");
  if (!changes.size) return null;
  return (
    <fieldset disabled={disabled} className="mt-6 min-w-0 rounded-card border border-border p-4 text-text sm:p-5">
      <legend className="px-1 text-lg font-bold">{t("title")}</legend>
      <p className="mb-2 text-sm leading-relaxed text-muted">{t("description", { count: changes.size })}</p>
      <Switch checked={rename} onChange={onRename} label={t("rename")} />
      {rename && (
        <div className="ml-2 border-l-2 border-border pl-4">
          <Switch
            checked={keepPrevious}
            onChange={onKeepPrevious}
            label={t("keepPrevious")}
            hint={t("keepPreviousHint")}
          />
        </div>
      )}
      <details className="mt-2 rounded-field border border-border">
        <summary className="cursor-pointer px-3 py-3 text-sm font-semibold text-accent-soft-text">
          {t("compare", { count: changes.size })}
        </summary>
        <ul
          className="max-h-64 divide-y divide-border overflow-y-auto border-t border-border px-3"
          tabIndex={0}
          aria-label={t("compareAria")}
        >
          {Array.from(changes, ([id, { before, after }]) => (
            <li key={id} className="grid gap-2 py-3 text-sm sm:grid-cols-2">
              <span className="wrap-anywhere">
                <span className="block text-muted">{t("currentName")}</span>
                {before}
              </span>
              <span className="wrap-anywhere">
                <span className="block text-muted">{t("csvName")}</span>
                {after}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </fieldset>
  );
}

function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={`relative h-6 w-10.5 shrink-0 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent ${checked ? "bg-accent" : "bg-track"}`}
      >
        <span
          className={`absolute top-0.75 left-0.75 size-4.5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-4.5" : ""}`}
        />
      </span>
      <span className="min-w-0">
        <span className="block font-semibold">{label}</span>
        {hint && <span className="mt-0.5 block text-sm text-muted">{hint}</span>}
      </span>
    </label>
  );
}

export function ImportComplete({ result, account }: { result: ImportResult; account: ImportAccount }) {
  const t = useTranslations("statementImport.complete");
  return (
    <section role="status" className="mx-auto w-full max-w-lg space-y-5 py-2 text-base text-text">
      <div className="rounded-card border border-border bg-surface-2 px-4 py-5 text-center">
        <span
          aria-hidden="true"
          className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-pos-soft text-pos"
        >
          <Icon name="check" size={24} />
        </span>
        <h3 className="mb-1 font-medium wrap-break-word">{t("balanceOf", { name: account.name })}</h3>
        <Money value={result.balanceCents / 100} size={30} weight={450} dimOpacity={0.85} display />
      </div>
      <DecisionCounts
        counts={[
          { label: t("added"), count: result.imported },
          { label: t("linked"), count: result.matched },
          { label: t("alreadyImported"), count: result.alreadyImported },
          ...(result.divided ? [{ label: t("divided"), count: result.divided }] : []),
          ...(result.renamed ? [{ label: t("renamed"), count: result.renamed }] : []),
        ]}
      />
    </section>
  );
}
