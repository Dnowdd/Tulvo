import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../lib/statement-csv.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
});
const { inspectStatementCsv, parseStatementCsv } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);
const csv = (text) => Buffer.from(text);

test("recognizes the Santander preamble and keeps file order, cent values, details, and closing balance", () => {
  const file = csv(
    '\uFEFFExtrato de conta corrente\r\nCliente;Example\r\n\r\nLançamentos:\r\nData;Descrição;Detalhe;Valor;Saldo\r\n02/12/2026;PIX ENVIADO;"Store; \"\"Center\"\"";-R$ 1.234,56;R$ 100,00\r\n01/12/2026;PIX RECEBIDO;;R$ 240,00;R$ 1.334,56\r\n',
  );
  const inspection = inspectStatementCsv(file);
  assert.equal(inspection.profile, "santander");
  assert.equal(inspection.delimiter, ";");
  assert.equal(inspection.headerRow, 5);
  const result = parseStatementCsv(file);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(
    result.rows.map((row) => row.date),
    ["2026-12-02", "2026-12-01"],
  );
  assert.deepEqual(
    result.rows.map((row) => row.amountCents),
    [-123456, 24000],
  );
  assert.equal(result.rows[0].detail, 'Store; "Center"');
  assert.equal(result.rows[0].externalId, null);
  assert.equal(result.closingBalanceCents, 10000);
});

test("recognizes the Nubank layout with identifiers and quoted descriptions", () => {
  const file = csv('Data,Valor,Identificador,Descrição\n2026-11-30,-18.07,0007,"Store, Downtown"\n');
  assert.equal(inspectStatementCsv(file).profile, "nubank");
  const { rows, issues } = parseStatementCsv(file);
  assert.deepEqual(issues, []);
  assert.deepEqual(rows[0], {
    line: 2,
    date: "2026-11-30",
    description: "Store, Downtown",
    detail: null,
    amountCents: -1807,
    balanceCents: null,
    externalId: "0007",
    category: null,
  });
});

test("maps custom columns and reads Windows-1252 and separate debit and credit values", () => {
  const file = Buffer.from(
    "Statement info\nDate|Description|Debit|Credit|Tag\n12/24/2026|Natal Café|1.234,56||Comida\n12/25/2026|Gift||100,00|Presentes\n",
    "latin1",
  );
  const layout = inspectStatementCsv(file, "|", 2);
  assert.equal(layout.profile, "custom");
  assert.equal(layout.headerRow, 2);
  const { rows, issues } = parseStatementCsv(file, {
    delimiter: "|",
    headerRow: layout.headerRow,
    dateFormat: "mdy",
    amountFormat: "decimal-comma",
    mapping: { date: 0, description: 1, debit: 2, credit: 3, category: 4 },
  });
  assert.deepEqual(issues, []);
  assert.deepEqual(
    rows.map((row) => [row.description, row.amountCents, row.category]),
    [
      ["Natal Café", -123456, "Comida"],
      ["Gift", 10000, "Presentes"],
    ],
  );
});

test("requires explicit instructions for ambiguous custom dates and grouped amounts", () => {
  const file = csv("Data;Descrição;Valor\n02/12/2026;Store;1.234\n");
  assert.equal(parseStatementCsv(file).issues[0].code, "invalidDate");
  assert.equal(parseStatementCsv(file, { dateFormat: "dmy" }).issues[0].code, "invalidAmount");
  const { rows, issues } = parseStatementCsv(file, { dateFormat: "dmy", amountFormat: "decimal-comma" });
  assert.deepEqual(issues, []);
  assert.equal(rows[0].date, "2026-12-02");
  assert.equal(rows[0].amountCents, 123400);
});

test("infers formats from unambiguous rows and keeps malformed physical line numbers", () => {
  const file = csv(
    'Date,Description,Amount\n07/30/2026,"Two\nlines",10.45\n08/01/2026,"broken"text,1\n02/30/2026,Invalid date,45.12\n08/02/2026,Thousands,"1,234"\n',
  );
  const { rows, issues } = parseStatementCsv(file);
  assert.deepEqual(
    rows.map((row) => [row.line, row.date, row.amountCents]),
    [
      [2, "2026-07-30", 1045],
      [6, "2026-08-02", 123400],
    ],
  );
  assert.equal(rows[0].description, "Two\nlines");
  assert.deepEqual(
    issues.map((issue) => issue.line),
    [4, 5],
  );
});

test("uses a directional amount column and recognizes chronological same-day balances", () => {
  const file = csv(
    "Data;Descrição;Valor;D/C;Saldo\n2026-12-01;First;100.00;C;100.00\n2026-12-01;Second;10.00;D;90.00\n",
  );
  const { rows, issues, closingBalanceCents } = parseStatementCsv(file);
  assert.deepEqual(issues, []);
  assert.deepEqual(
    rows.map((row) => row.amountCents),
    [10000, -1000],
  );
  assert.equal(closingBalanceCents, 9000);
});

test("validates options and keeps duplicate bank identifiers intact for reconciliation", () => {
  const file = csv("Date,Description,Amount,Transaction ID\n2026-12-01,First,10,Ab1\n2026-12-01,First,10,Ab1\n");
  assert.throws(() => parseStatementCsv(file, { delimiter: ":" }), { code: "invalidDelimiter" });
  assert.throws(() => parseStatementCsv(file, { mapping: { amount: 9 } }), { code: "missingMappedColumns" });
  assert.deepEqual(
    parseStatementCsv(file).rows.map((row) => row.externalId),
    ["Ab1", "Ab1"],
  );
});
