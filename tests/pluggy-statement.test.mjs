import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

function moduleUrl(path, rewrite = (code) => code) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  });
  return `data:text/javascript;base64,${Buffer.from(rewrite(outputText)).toString("base64")}`;
}

const statementUrl = moduleUrl("../lib/pluggy/statement.ts");
const { pluggyAmountInBrl, pluggyDay, pluggyStatementCsv, pluggyToday } = await import(statementUrl);
const { parseStatementCsv } = await import(moduleUrl("../lib/statement-csv.ts"));
const { bankReviewCsv, bankReviewMatches, cardReviewRows, hasInitialBankReview, mergeReview, refreshCardReview } =
  await import(
    moduleUrl("../lib/pluggy/sync-review.ts", (code) => code.replace("@/lib/pluggy/statement", statementUrl))
  );
const { signPluggyStatement, verifyPluggyStatement } = await import(
  moduleUrl("../lib/pluggy/source-proof.ts", (code) => code.replace('import "server-only";', ""))
);
const { cardReviewVersion } = await import(
  moduleUrl("../lib/pluggy/sync-card.ts", (code) =>
    code.replace('import "server-only";', "").replace("@/lib/dates", moduleUrl("../lib/dates.ts")),
  )
);

test("keeps date-only Pluggy dates and converts timed ones to São Paulo", () => {
  assert.equal(pluggyDay("2026-11-15T00:00:00.000Z"), "2026-11-15");
  assert.equal(pluggyDay("2026-11-15T02:30:00.000Z"), "2026-11-14");
  assert.equal(pluggyDay("2026-11-15T15:00:00.000Z"), "2026-11-15");
  assert.equal(pluggyDay("not a date"), null);
  assert.equal(pluggyToday(new Date("2026-11-15T00:00:00.000Z")), "2026-11-14");
});

test("recognizes an initial bank review even before transactions are fetched", () => {
  assert.equal(hasInitialBankReview({ kind: "bank", rows: [], initial: true }), true);
  assert.equal(hasInitialBankReview({ kind: "bank", rows: [] }), false);
  assert.equal(hasInitialBankReview({ kind: "card", rows: [], initial: true }), false);
  assert.equal(hasInitialBankReview(null), false);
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

test("bank review preserves signed amounts and external ids without a partial closing balance", () => {
  const pending = {
    date: "2026-11-02",
    description: 'Pagamento; "do cartão"\nReferência 123',
    detail: "Conta principal",
    amountCents: -36510,
    externalId: "bank-1",
  };
  const parsed = parseStatementCsv(Buffer.from(bankReviewCsv([pending])));

  assert.deepEqual(parsed.issues, []);
  assert.equal(parsed.closingBalanceCents, null);
  assert.equal(bankReviewMatches(parsed.rows[0], pending), true);
  assert.equal(bankReviewMatches({ ...parsed.rows[0], amountCents: -1 }, pending), false);
});

test("review refresh replaces revised pending entries and filters handled identities", () => {
  const known = { externalId: "handled", date: "2026-11-01", description: "Already handled", amountCents: 10 };
  const pending = { externalId: "pending", date: "2026-11-03", description: "Old memo", amountCents: 200 };
  const revised = { ...pending, date: "2026-11-04", description: "Latest memo" };

  assert.deepEqual(mergeReview([pending, known], [known, revised], new Set(["handled"])), [revised]);
});

test("card review removes an entry dropped from a complete refresh and retains older or partially refreshed entries", () => {
  const earlier = { externalId: "earlier", date: "2026-10-30", description: "Earlier", amountCents: 10 };
  const removed = { externalId: "removed", date: "2026-11-03", description: "Old memo", amountCents: 200 };
  const latest = { ...removed, externalId: "replacement", description: "Updated memo" };
  const window = { firstDay: "2026-11-01", lastDay: "2026-11-30" };

  assert.deepEqual(refreshCardReview([earlier, removed], [latest], new Set(), window), [earlier, latest]);
  assert.deepEqual(refreshCardReview([earlier, removed], [latest], new Set(), null), [earlier, removed, latest]);
});

test("card review stages settled debits, using the bank id and omitting payments and pending charges", () => {
  const purchase = {
    id: "original",
    providerId: "stable",
    type: "DEBIT",
    status: "POSTED",
    date: "2026-11-14",
    amount: 55,
    description: "Cinema",
  };
  const rows = cardReviewRows(
    [
      purchase,
      { ...purchase, id: "replacement" },
      { ...purchase, id: "pending", providerId: null, status: "PENDING" },
      { ...purchase, id: "future", providerId: null, date: "2026-12-14" },
      { ...purchase, id: "payment", providerId: null, description: "Pgto de fatura" },
      { ...purchase, id: "statement-payment", providerId: null, operationType: "PAGAMENTO_FATURA" },
      { ...purchase, id: "classified-refund", providerId: null, operationType: "ESTORNO" },
      { ...purchase, id: "refund", providerId: null, type: "CREDIT" },
      { ...purchase, id: "foreign", providerId: null, currencyCode: "USD" },
      { ...purchase, id: "converted", providerId: null, currencyCode: "USD", amountInAccountCurrency: 244.65 },
    ],
    "2026-11-01",
    "2026-11-30",
  );

  assert.deepEqual(mergeReview([], rows, new Set()), [
    { externalId: "provider:stable", date: "2026-11-14", amountCents: 5500, description: "Cinema" },
    { externalId: "pluggy:converted", date: "2026-11-14", amountCents: 24465, description: "Cinema" },
  ]);
});

test("transaction amounts never apply an unconverted foreign currency to a BRL account", () => {
  const movement = { id: "bank-1", type: "DEBIT", date: "2026-11-14", description: "Cinema", amount: 55 };
  assert.equal(pluggyAmountInBrl({ ...movement, currencyCode: "BRL" }), 55);
  assert.equal(pluggyAmountInBrl({ ...movement, currencyCode: "USD" }), null);
  assert.equal(pluggyAmountInBrl({ ...movement, currencyCode: "USD", amountInAccountCurrency: 244.65 }), 244.65);
});

test("card review versions change when a transaction is restated without a new id", () => {
  const row = { externalId: "provider:stable", date: "2026-11-14", description: "Cinema", amountCents: 5500 };
  const version = cardReviewVersion(row);
  assert.equal(cardReviewVersion({ ...row }), version);
  assert.notEqual(cardReviewVersion({ ...row, amountCents: 5900 }), version);
  assert.notEqual(cardReviewVersion({ ...row, date: "2026-11-15" }), version);
  assert.notEqual(cardReviewVersion({ ...row, description: "Theater" }), version);
});

test("one-time Pluggy import proof covers the exact CSV bytes and current user", (context) => {
  context.mock.method(Date, "now", () => Date.parse("2026-11-16T00:00:00.000Z"));
  const previous = process.env.BETTER_AUTH_SECRET;
  process.env.BETTER_AUTH_SECRET = "pluggy-proof-test";
  try {
    const csv = bankReviewCsv([]);
    const proof = signPluggyStatement("user-1", csv);
    assert.equal(verifyPluggyStatement("user-1", Buffer.from(csv), proof), true);
    assert.equal(verifyPluggyStatement("user-2", Buffer.from(csv), proof), false);
    assert.equal(verifyPluggyStatement("user-1", Buffer.from(csv + " "), proof), false);
    assert.equal(verifyPluggyStatement("user-1", Buffer.from(csv), "invalid"), false);
  } finally {
    if (previous === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = previous;
  }
});
