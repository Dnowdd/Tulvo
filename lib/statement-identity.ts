import { createHash } from "node:crypto";
import type { CsvIssue, CsvRow } from "./statement-csv";

export interface IdentifiedStatementRow extends CsvRow {
  fingerprint: string;
}

export function canLinkPriorImport(row: Pick<CsvRow, "externalId" | "balanceCents">) {
  return !row.externalId && row.balanceCents === null;
}

function hash(parts: unknown[]) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

function normalize(text: string | null) {
  return text?.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase() ?? "";
}

export function identifyStatementRows(rows: CsvRow[]) {
  const identities = new Map<string, string>();
  const conflicts = new Set<string>();
  const occurrences = new Map<string, number>();
  const issues: CsvIssue[] = [];
  const seenIds = new Set<string>();
  const entries = rows.map((row) => {
    const base = hash([row.date, row.amountCents, normalize(row.description), normalize(row.detail), row.balanceCents]);
    if (row.externalId) {
      const existing = identities.get(row.externalId);
      if (existing && existing !== base) conflicts.add(row.externalId);
      identities.set(row.externalId, base);
    }
    return { row, base };
  });
  const exportKey = hash(entries.map(({ row, base }) => JSON.stringify([base, row.externalId])).sort());
  const identified: IdentifiedStatementRow[] = [];
  for (const { row, base } of entries) {
    if (row.externalId) {
      if (row.externalId.length > 255 || conflicts.has(row.externalId) || seenIds.has(row.externalId)) {
        const message =
          row.externalId.length > 255
            ? "O ID do lançamento excede 255 caracteres."
            : conflicts.has(row.externalId)
              ? "Este ID aparece em lançamentos diferentes. Confira a coluna de ID."
              : "ID repetido. A primeira linha idêntica foi mantida.";
        issues.push({ line: row.line, message });
        continue;
      }
      seenIds.add(row.externalId);
      identified.push({ ...row, fingerprint: hash(["bank-id-v1", row.externalId]) });
      continue;
    }
    const occurrence = (occurrences.get(base) ?? 0) + 1;
    occurrences.set(base, occurrence);
    const fingerprint = canLinkPriorImport(row)
      ? hash(["statement-export-row-v1", exportKey, base, occurrence])
      : hash(["statement-row-v1", base, occurrence]);
    identified.push({ ...row, fingerprint });
  }
  return { rows: identified, issues };
}
