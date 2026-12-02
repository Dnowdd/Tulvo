import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../lib/statement-identity.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
});
const { identifyStatementRows } = await import(
  "data:text/javascript;base64," + Buffer.from(outputText).toString("base64")
);

function entry(overrides = {}) {
  return {
    line: 4,
    date: "2026-11-22",
    description: "Pix recebido",
    detail: "Loja Azul",
    amountCents: 2500,
    balanceCents: 9800,
    externalId: null,
    category: null,
    ...overrides,
  };
}

test("recognizes the same statement row in an overlapping export", () => {
  const original = identifyStatementRows([entry()]).rows[0];
  const otherExport = identifyStatementRows([
    entry({ line: 8, description: " PIX  RECEBIDO ", detail: "Loja azul", category: "Other" }),
    entry({ line: 9, date: "2026-11-23" }),
  ]);
  assert.equal(original.fingerprint, otherExport.rows[0].fingerprint);
});

test("keeps repeated transactions distinct using running balance and occurrence", () => {
  const result = identifyStatementRows([entry(), entry({ line: 5 }), entry({ line: 6, balanceCents: 12300 })]);
  assert.equal(new Set(result.rows.map((row) => row.fingerprint)).size, 3);
  assert.deepEqual(result.issues, []);
});

test("requires reconciliation across different exports when a row has no bank ID or running balance", () => {
  const pending = entry({ balanceCents: null });
  const first = identifyStatementRows([pending]);
  const overlapping = identifyStatementRows([pending, entry({ line: 8, date: "2026-11-23" })]);
  const reordered = identifyStatementRows([entry({ line: 8, date: "2026-11-23" }), pending]);
  assert.notEqual(first.rows[0].fingerprint, overlapping.rows[0].fingerprint);
  assert.equal(overlapping.rows[0].fingerprint, reordered.rows[1].fingerprint);
});

test("bank identifiers retain leading zeros and override statement content changes", () => {
  const { rows } = identifyStatementRows([entry({ externalId: "007" }), entry({ line: 6, externalId: "7" })]);
  const changed = identifyStatementRows([entry({ externalId: "007", line: 1, description: "Updated memo" })]);
  assert.notEqual(rows[0].fingerprint, rows[1].fingerprint);
  assert.equal(rows[0].fingerprint, changed.rows[0].fingerprint);
  assert.equal(rows[0].externalId, "007");
});

test("keeps one identical occurrence and excludes conflicting bank IDs", () => {
  const { rows, issues } = identifyStatementRows([
    entry({ externalId: "same" }),
    entry({ line: 5, externalId: "same" }),
    entry({ line: 6, externalId: "conflict" }),
    entry({ line: 7, externalId: "conflict", amountCents: 3456 }),
  ]);
  assert.deepEqual(
    rows.map((row) => row.line),
    [4],
  );
  assert.deepEqual(
    issues.map((issue) => issue.line),
    [5, 6, 7],
  );
});
