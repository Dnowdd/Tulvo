import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

async function load(path) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

const { pluggyDay, pluggyStatementCsv } = await load("../lib/pluggy/statement.ts");
const { parseStatementCsv } = await load("../lib/statement-csv.ts");

test("keeps date-only Pluggy dates and converts timed ones to São Paulo", () => {
  assert.equal(pluggyDay("2026-11-15T00:00:00.000Z"), "2026-11-15");
  assert.equal(pluggyDay("2026-11-15T02:30:00.000Z"), "2026-11-14");
  assert.equal(pluggyDay("2026-11-15T15:00:00.000Z"), "2026-11-15");
  assert.equal(pluggyDay("not a date"), null);
});

test("builds a CSV the statement parser reads with bank ids, signs, details and closing balance", () => {
  const { csv, count } = pluggyStatementCsv([
    {
      id: "c",
      description: 'Mercado; "Bom"',
      amount: -50.1,
      date: "2026-11-03T00:00:00.000Z",
      balance: 899.9,
      type: "DEBIT",
    },
    {
      id: "b",
      description: "PIX recebido",
      amount: 200,
      date: "2026-11-02T00:00:00.000Z",
      balance: 950,
      type: "CREDIT",
      paymentData: { payer: { name: "Ana" } },
    },
    { id: "a", description: "Aluguel", amount: 1250, date: "2026-11-02T00:00:00.000Z", balance: 750, type: "DEBIT" },
    {
      id: "p",
      description: "Agendado",
      amount: -10,
      date: "2026-11-04T00:00:00.000Z",
      type: "DEBIT",
      status: "PENDING",
    },
    {
      id: "u",
      description: "Netflix",
      amount: -11,
      amountInAccountCurrency: -58.3,
      date: "2026-11-03T00:00:00.000Z",
      balance: null,
      type: "DEBIT",
    },
  ]);
  assert.equal(count, 4);
  const parsed = parseStatementCsv(Buffer.from(csv));
  assert.deepEqual(parsed.issues, []);
  assert.deepEqual(
    parsed.rows.map((row) => [
      row.date,
      row.description,
      row.detail,
      row.amountCents,
      row.balanceCents,
      row.externalId,
    ]),
    [
      ["2026-11-02", "Aluguel", null, -125000, 75000, "a"],
      ["2026-11-02", "PIX recebido", "Ana", 20000, 95000, "b"],
      ["2026-11-03", 'Mercado; "Bom"', null, -5010, 89990, "c"],
      ["2026-11-03", "Netflix", null, -5830, null, "u"],
    ],
  );
});
