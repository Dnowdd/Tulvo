import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/invoice-reconciliation.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});

const { invoiceComparisonCycle, invoiceCandidateRanges, reconcilePluggyInvoice, reportedInvoiceOptions } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const previous = { id: "oct", dueDate: "2026-10-10", closingDate: "2026-10-02", totalCents: 0 };
const selected = { id: "nov", dueDate: "2026-11-10", closingDate: "2026-11-02", totalCents: 42_100 };
const following = {
  id: "dec",
  dueDate: "2026-12-10",
  closingDate: "2026-12-02",
  totalCents: 50_000,
  payments: [{ id: "payment", date: "2026-11-09", amountCents: 20_000, type: "MINIMUM_PAYMENT" }],
  charges: { chargeableCents: 1_200, ambiguous: false },
};

function purchase(id, overrides = {}) {
  return {
    billId: selected.id,
    externalId: `pluggy:${id}`,
    sourcePluggyId: id,
    date: "2026-09-17",
    billPostDate: "2026-11-01",
    description: "Example merchant",
    amountCents: 700,
    kind: "purchase",
    ...overrides,
  };
}

function compare({ rows = [], bills = [previous, selected, following], complete = true, ...options } = {}) {
  const evidence = { rows, bills, collectedAt: "2026-12-14T16:00:00.000Z", complete };
  const choices = reportedInvoiceOptions(evidence);
  return reconcilePluggyInvoice({
    bill: choices.find((bill) => bill.id === selected.id),
    bills: choices,
    identities: [],
    local: [],
    evidence,
    ...options,
  });
}

test("the exact statement includes purchases from other months, and renamed ledger entries use source identity", () => {
  const local = { id: "entry", day: "2026-09-16", description: "Renamed manually", amountCents: 500 };
  const result = compare({
    rows: [purchase("same"), purchase("missing"), purchase("older", { billId: previous.id })],
    identities: [
      { externalId: "pluggy:same", sourcePluggyId: "same", cardExpenseId: local.id, matchReason: "created", local },
    ],
  });
  assert.deepEqual(
    result.lines.map(({ status }) => status),
    ["differentAmount", "missingLocal"],
  );
  assert.equal(result.lines[0].differenceCents, 200);
  assert.equal(result.linkedLocalCents, 500);
  assert.equal(result.linkedDifferenceCents, 41_600);
  assert.equal(result.providerLineTotalCents, 1_400);
});

test("one local entry does not count as an unambiguous match for two bank entries", () => {
  const local = [{ id: "entry", day: "2026-09-18", description: "Example merchant", amountCents: 700, identity: null }];
  assert.equal(compare({ rows: [purchase("first")], local }).lines[0].status, "possibleMatch");
  assert.deepEqual(
    compare({ rows: [purchase("first"), purchase("second")], local }).lines.map(({ status }) => status),
    ["ambiguous", "ambiguous"],
  );
  assert.equal(compare({ rows: [purchase("first")], complete: false }).lines[0].status, "unverified");
  assert.equal(compare({ rows: [purchase("first")], local, localComplete: false }).lines[0].status, "unverified");
});

test("compares partial payments from the next billing cycle only and avoids uncertain outstanding amounts", () => {
  assert.deepEqual(compare().payment, {
    state: "partial",
    reportedCents: 20_000,
    chargesCents: 1_200,
    remainingCents: 23_300,
  });
  const exact = { ...following, payments: [{ ...following.payments[0], amountCents: 43_300, type: "FULL_PAYMENT" }] };
  assert.equal(compare({ bills: [selected, exact] }).payment.state, "settled");
  assert.equal(
    compare({ bills: [selected, { ...exact, charges: { chargeableCents: 1_200, ambiguous: true } }] }).payment.state,
    "reported",
  );
  assert.equal(compare({ bills: [selected, following, { ...following, id: "dec-second" }] }).payment.state, "unknown");
  assert.equal(compare({ bills: [selected] }).payment.state, "unknown");
  assert.equal(compare({ complete: false }).payment.state, "reported");
});

test("the estimated date window requires consecutive statements with previous and current closing dates", () => {
  const bills = reportedInvoiceOptions({ bills: [previous, selected] });
  const cycle = invoiceComparisonCycle(bills[0], bills);
  assert.deepEqual(cycle, { startAfterDay: "2026-10-02", endDay: "2026-11-02" });
  assert.deepEqual(invoiceCandidateRanges([], cycle), [{ fromDay: "2026-10-03", toDay: "2026-11-02" }]);
  assert.equal(invoiceComparisonCycle(bills[0], [bills[0]]), null);
});

test("groups only the selected statement by reported last four digits and keeps signed adjustments", () => {
  const result = compare({
    rows: [
      purchase("main", { cardLast4: "0011" }),
      purchase("extra", { cardLast4: "2222", amountCents: 1_000 }),
      purchase("refund", { cardLast4: "2222", amountCents: -200, kind: "adjustment" }),
      purchase("unknown"),
      purchase("other", { cardLast4: "3333", billId: previous.id }),
    ],
  });
  assert.deepEqual(result.cardOrigins, [
    { cardLast4: "0011", lineCount: 1, reportedCents: 700 },
    { cardLast4: "2222", lineCount: 2, reportedCents: 800 },
    { cardLast4: null, lineCount: 1, reportedCents: 700 },
  ]);
  assert.deepEqual(
    result.lines.map(({ cardLast4 }) => cardLast4),
    ["0011", "2222", "2222", undefined],
  );
  assert.equal(result.providerLineTotalCents, 2_200);
});

test("suppress card totals with unknown amounts or duplicate identities and omit an all-unknown breakdown", () => {
  const duplicate = purchase("shared", { cardLast4: "0011" });
  const result = compare({
    rows: [
      duplicate,
      { ...duplicate, sourcePluggyId: "duplicate" },
      purchase("unknown-amount", { cardLast4: "2222", amountCents: null }),
      purchase("invalid", { cardLast4: "12345678" }),
    ],
  });
  assert.deepEqual(result.cardOrigins, [
    { cardLast4: "0011", lineCount: 2, reportedCents: null },
    { cardLast4: "2222", lineCount: 1, reportedCents: null },
    { cardLast4: null, lineCount: 1, reportedCents: 700 },
  ]);
  assert.deepEqual(compare({ rows: [purchase("unknown")] }).cardOrigins, []);
});
