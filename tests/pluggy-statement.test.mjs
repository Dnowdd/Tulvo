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
const reviewUrl = moduleUrl("../lib/pluggy/sync-review.ts", (code) =>
  code.replace("@/lib/pluggy/statement", statementUrl),
);
const {
  bankReviewCsv,
  bankReviewMatches,
  cardReviewRows,
  cardInitialReviewedThrough,
  cardPendingReview,
  hasInitialBankReview,
  mergeReview,
} = await import(reviewUrl);
const { signPluggyStatement, verifyPluggyStatement } = await import(
  moduleUrl("../lib/pluggy/source-proof.ts", (code) => code.replace('import "server-only";', ""))
);
const { cardNoticeVersion, cardReviewVersion, planCardSync, unmatchedCardReviewIds } = await import(
  moduleUrl("../lib/pluggy/sync-card.ts", (code) =>
    code
      .replace('import "server-only";', "")
      .replace("@/lib/dates", moduleUrl("../lib/dates.ts"))
      .replaceAll(
        "./card-source-version",
        moduleUrl("../lib/pluggy/card-source-version.ts", (source) => source.replace("./sync-review", reviewUrl)),
      )
      .replace("./sync-review", reviewUrl),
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

const cardPurchase = {
  id: "original",
  providerId: null,
  type: "DEBIT",
  status: "POSTED",
  date: "2026-11-14",
  amount: 55,
  description: "Café Cinema",
  creditCardMetadata: { paymentType: "SINGLE" },
};
const cardWindow = { firstDay: "2026-11-01", lastDay: "2026-11-30" };

test("card review bulk selection excludes provider notices, possible duplicates and already recorded purchases", () => {
  const clear = { externalId: "clear", date: "2026-11-14", description: "Corner shop", amountCents: 900 };
  const refund = { ...clear, externalId: "refund", amountCents: 800, issue: "refund" };
  const paired = { ...clear, externalId: "paired", description: "Book store", amountCents: 2500 };
  const duplicate = { ...paired, externalId: "duplicate" };
  const recorded = { ...clear, externalId: "recorded", description: "Cinema", amountCents: 3500 };
  const candidates = [
    {
      id: "saved",
      date: new Date("2026-11-15"),
      description: "Cinema",
      amount: { toNumber: () => 35 },
      pluggyTransaction: { externalId: "old" },
    },
  ];
  assert.deepEqual([...unmatchedCardReviewIds([clear, refund, paired, duplicate, recorded], candidates)], ["clear"]);
});

function cardPlan(transactions, options = {}) {
  return planCardSync({
    previous: [],
    identities: [],
    candidates: [],
    autoAfter: "2026-11-10",
    paidThrough: null,
    completeWindow: cardWindow,
    current: cardReviewRows(transactions, cardWindow.firstDay, cardWindow.lastDay),
    ...options,
  });
}

test("only purchases after the first resolved review date can become automatic", () => {
  assert.equal(cardInitialReviewedThrough({ kind: "card", rows: [] }), null);
  const staged = cardPlan([cardPurchase], { autoAfter: null });
  assert.equal(staged.automatic.length, 0);
  assert.equal(staged.rows.length, 1);
  const reviewedThrough = cardInitialReviewedThrough(cardPendingReview([], "2026-11-14"));
  const history = cardPlan([cardPurchase], { autoAfter: reviewedThrough });
  assert.equal(history.automatic.length, 0);
  assert.equal(history.rows[0].externalId, "pluggy:original");
  assert.equal(cardPlan([{ ...cardPurchase, date: "2026-11-15" }], { autoAfter: reviewedThrough }).automatic.length, 1);
});

test("matches a unique strong local purchase, avoiding duplicates, ambiguity and historical new charges", () => {
  const local = {
    id: "local-1",
    description: "CAFE-CINEMA",
    date: new Date(cardPurchase.date),
    amount: { toNumber: () => 55 },
    pluggyTransaction: null,
  };
  const exact = cardPlan([cardPurchase], { candidates: [local], paidThrough: "2026-11-15" });
  assert.equal(exact.automatic[0].expenseId, local.id);
  assert.equal(cardPlan([cardPurchase], { paidThrough: "2026-11-15" }).rows.length, 1);

  const cases = [
    [local, { ...local, id: "local-2" }],
    [{ ...local, date: new Date("2026-11-15") }],
    [{ ...local, description: "Unknown merchant" }],
    [{ ...local, pluggyTransaction: { externalId: "pluggy:already-assigned" } }],
    [{ ...local, amount: { toNumber: () => 56 } }],
  ];
  for (const candidates of cases) {
    assert.equal(cardPlan([cardPurchase], { candidates }).automatic.length, 0);
  }
});

test("only confirmed simple purchases are eligible and nearby lookalikes stay in review", () => {
  const cases = [
    { creditCardMetadata: { paymentType: "INSTALLMENT" } },
    { creditCardMetadata: { paymentType: "A_VISTA", totalInstallments: 5 } },
    { creditCardMetadata: { otherCreditsType: "REVOLVING_CREDIT", paymentType: "SINGLE" } },
    { operationType: "TARIFA" },
    { description: "Cinema 1/4" },
    { creditCardMetadata: null },
    { status: null },
  ];
  for (const fields of cases) {
    const plan = cardPlan([{ ...cardPurchase, ...fields }]);
    assert.equal(plan.automatic.length, 0);
    assert.equal(plan.rows.length, 1);
  }
  assert.equal(cardPlan([{ ...cardPurchase, status: "PENDING" }]).rows.length, 0);
  assert.equal(cardPlan([{ ...cardPurchase, status: "PENDING" }]).automatic.length, 0);
  const twins = cardPlan([cardPurchase, { ...cardPurchase, id: "second" }]);
  assert.equal(twins.automatic.length, 0);
  assert.equal(twins.rows.length, 2);
  const staged = cardPlan([cardPurchase], { autoAfter: null }).rows;
  assert.equal(cardPlan([cardPurchase], { previous: staged }).automatic.length, 0);
  assert.equal(cardPlan([], { previous: staged }).rows[0].issue, "missing");
  assert.equal(cardPlan([], { previous: staged, completeWindow: null }).rows[0].issue, undefined);
  assert.equal(cardPlan([cardPurchase], { completeWindow: null }).automatic.length, 0);
});

test("idempotently keeps a linked purchase and stages provider corrections and refunds without charging again", () => {
  const original = cardPlan([cardPurchase]).automatic[0].row;
  const identity = {
    externalId: original.externalId,
    cardExpenseId: "local-1",
    sourceVersion: original.sourceVersion,
    sourcePluggyId: original.sourcePluggyId,
  };
  const same = cardPlan([{ ...cardPurchase, providerId: "bank-id" }], { identities: [identity] });
  assert.equal(same.rows.length, 0);
  assert.equal(same.automatic.length, 0);
  assert.equal(same.alreadyPresent, 1);

  const changed = [{ ...cardPurchase, providerId: "bank-id", amount: 56 }];
  const correction = cardPlan(changed, { identities: [identity] });
  assert.equal(correction.automatic.length, 0);
  assert.equal(correction.rows[0].issue, "change");
  assert.equal(cardReviewVersion(correction.rows[0]) === cardReviewVersion(original), false);
  assert.equal(
    cardPlan(changed, { identities: [{ ...identity, sourceVersion: correction.rows[0].sourceVersion }] }).rows.length,
    0,
  );

  const restatedAsInstallment = cardPlan([{ ...cardPurchase, creditCardMetadata: { paymentType: "INSTALLMENT" } }], {
    identities: [identity],
  });
  assert.equal(restatedAsInstallment.rows[0].issue, "change");

  const refund = { ...cardPurchase, id: "refund", type: "CREDIT", operationType: "ESTORNO" };
  const plan = cardPlan([refund, cardPurchase]);
  assert.equal(plan.automatic.length, 0);
  assert.equal(plan.rows.find(({ externalId }) => externalId === "pluggy:refund").issue, "refund");
});

test("bank bill payments are omitted and inconsistent purchases sharing an identity require acknowledgment", () => {
  const omitted = cardPlan([
    { ...cardPurchase, description: "Pgto de fatura" },
    { ...cardPurchase, operationType: "PAGAMENTO_FATURA", type: "CREDIT" },
    { ...cardPurchase, currencyCode: "USD" },
    { ...cardPurchase, date: "2026-12-14" },
  ]);
  assert.deepEqual(omitted.rows, []);
  assert.deepEqual(omitted.automatic, []);

  const first = { ...cardPurchase, providerId: "stable" };
  const conflicting = { ...first, id: "replacement", amount: 56 };
  const conflict = cardPlan([first, conflicting]);
  assert.equal(conflict.automatic.length, 0);
  assert.equal(conflict.rows.length, 1);
  assert.equal(conflict.rows[0].issue, "conflict");

  const converted = cardPlan([{ ...cardPurchase, currencyCode: "USD", amountInAccountCurrency: 244.65 }]);
  assert.equal(converted.automatic[0].row.amountCents, 24465);
});

test("legacy identities compare the known local amount before recording the provider baseline", () => {
  const identity = {
    externalId: "pluggy:original",
    cardExpenseId: "local-1",
    sourceVersion: null,
    sourcePluggyId: null,
    cardExpense: { amount: { toNumber: () => 55 } },
  };
  const legacy = cardPlan([cardPurchase], { identities: [identity] });
  assert.equal(legacy.baseline.length, 1);
  assert.deepEqual(legacy.rows, []);
  const corrected = cardPlan([{ ...cardPurchase, amount: 550 }], { identities: [identity] });
  assert.equal(corrected.baseline.length, 0);
  assert.equal(corrected.automatic.length, 0);
  assert.equal(corrected.rows[0].issue, "change");
});

test("conflicting legacy aliases get one stable notice without changing either linked expense", () => {
  const persisted = [
    { externalId: "provider:stable", cardExpenseId: "local-1", sourceVersion: null, sourcePluggyId: null },
    { externalId: "provider:previous", cardExpenseId: "local-2", sourceVersion: null, sourcePluggyId: "original" },
  ];
  const report = [{ ...cardPurchase, providerId: "stable" }];
  const conflict = cardPlan(report, { identities: persisted });
  assert.deepEqual(conflict.automatic, []);
  assert.deepEqual(conflict.baseline, []);
  assert.equal(conflict.rows.length, 1);
  assert.equal(conflict.rows[0].issue, "conflict");
  assert.deepEqual(cardPlan(report, { identities: [...persisted].reverse() }).rows, conflict.rows);
});

test("acknowledging an ambiguous report does not discard the later resolved purchase", () => {
  const reports = [cardPurchase, { ...cardPurchase, providerId: "alternate", amount: 99 }];
  const conflict = cardPlan(reports).rows[0];
  const acknowledged = {
    externalId: conflict.externalId,
    cardExpenseId: null,
    sourceVersion: cardNoticeVersion(conflict),
    sourcePluggyId: conflict.sourcePluggyId,
  };
  assert.deepEqual(cardPlan(reports, { identities: [acknowledged] }).rows, []);
  const resolved = cardPlan([cardPurchase], { identities: [acknowledged] });
  assert.equal(resolved.automatic.length, 0);
  assert.equal(resolved.rows.length, 1);
  assert.equal(resolved.rows[0].issue, undefined);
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
