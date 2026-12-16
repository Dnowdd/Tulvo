import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/cash-projection-cards.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
});

const { cardDueDay, projectCardCommitments } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);
const today = "2026-12-16";
const end = "2027-02-28";
const card = { id: "card", name: "Card", closingDay: 10, dueDay: 18, evidence: null, expenses: [] };
const bill = (id, dueDate, closingDate, totalCents, extra = {}) => ({
  id,
  dueDate,
  closingDate,
  totalCents,
  minimumPaymentCents: null,
  payments: [],
  charges: null,
  ...extra,
});
const november = bill("nov", "2026-11-18", "2026-11-10", 1250);
const december = bill("dec", "2026-12-18", "2026-12-10", 12500);
const january = bill("jan", "2027-01-18", "2027-01-10", 1250, {
  charges: { chargeableCents: 500, ambiguous: false },
  payments: [{ id: "p", date: "2026-12-15", type: "MINIMUM_PAYMENT", amountCents: 100 }],
});
const line = (billId, number, date) => ({
  billId,
  externalId: `ext-${number}`,
  sourcePluggyId: `raw-${number}`,
  date,
  billPostDate: null,
  kind: "purchase",
  description: `Camera parcela ${number}/4`,
  amountCents: 1250,
  installment: { number, total: 4, purchaseDay: "2026-11-03" },
});
const evidence = {
  bills: [november, december, january],
  rows: [line("nov", 1, "2026-11-03"), line("dec", 2, "2026-12-03")],
  unbilledInstallments: [],
  collectedAt: "2026-12-16T14:00:00Z",
  complete: true,
};
const expense = (overrides = {}) => ({
  id: "x",
  day: "2026-12-03",
  description: "Camera",
  amountCents: 1250,
  paid: false,
  ...overrides,
});

function summary(result) {
  return result.commitments.map(({ day, amountCents, kind, confidence }) => [day, amountCents, kind, confidence]);
}

test("projects the configured closing and due cycles across year-end", () => {
  assert.equal(cardDueDay("2026-12-10", 10, 18), "2026-12-18");
  assert.equal(cardDueDay("2026-12-11", 10, 18), "2027-01-18");
  assert.equal(cardDueDay("2026-12-25", 25, 5), "2027-01-05");
  assert.equal(cardDueDay("2026-12-26", 25, 5), "2027-02-05");
});

test("includes confirmed remaining with charges and only forecasts installments outside reported invoices", () => {
  const result = projectCardCommitments(
    [{ ...card, evidence, expenses: [expense({ externalId: "pluggy:raw-2" })] }],
    today,
    end,
  );
  assert.deepEqual(summary(result), [
    ["2026-12-18", 12900, "invoice", "confirmed"],
    ["2027-01-18", 1250, "installment", "estimated"],
    ["2027-02-18", 1250, "installment", "estimated"],
  ]);
  assert.deepEqual([...result.representedInvoices.get(card.id)], ["2026-12"]);
  assert.equal(result.limitedCoverage, true);
});

test("preserves a real overdue day and avoids rolling local refunds into different cycles", () => {
  const result = projectCardCommitments(
    [
      {
        ...card,
        expenses: [
          expense({ id: "late", day: "2026-11-03" }),
          expense({ id: "late-refund", day: "2026-11-06", amountCents: -500 }),
          expense({ id: "new", day: "2026-12-12" }),
          expense({ id: "paid", paid: true }),
        ],
      },
    ],
    today,
    end,
  );
  assert.deepEqual(summary(result), [
    ["2026-11-18", 750, "invoice", "estimated"],
    ["2027-01-18", 1250, "invoice", "estimated"],
  ]);
});

test("uses posted local fallback with partial or stale evidence and skips duplicate forecasts", () => {
  const local = expense({ day: "2026-12-11", description: "Camera parcela 3/4" });
  const result = projectCardCommitments([{ ...card, evidence, expenses: [local] }], today, end);
  assert.deepEqual(summary(result), [
    ["2026-12-18", 12900, "invoice", "confirmed"],
    ["2027-01-18", 1250, "invoice", "estimated"],
    ["2027-02-18", 1250, "installment", "estimated"],
  ]);
  for (const invalid of [
    { ...evidence, complete: false },
    { ...evidence, collectedAt: "2026-12-01T14:00:00Z" },
  ]) {
    const fallback = projectCardCommitments([{ ...card, evidence: invalid, expenses: [local] }], today, end);
    assert.deepEqual(summary(fallback), [["2027-01-18", 1250, "invoice", "estimated"]]);
    assert.equal(fallback.limitedCoverage, true);
  }
});

test("discards bank estimates with newer local payments and does not count a proven settled invoice", () => {
  const paid = expense({ externalId: "pluggy:raw-2", paid: true, paidAt: "2026-12-16T15:00:00Z" });
  const unsettled = projectCardCommitments([{ ...card, evidence, expenses: [paid] }], today, end);
  assert.equal(
    unsettled.commitments.some(({ day }) => day === "2026-12-18"),
    false,
  );
  assert.ok(unsettled.limitedCoverage);

  const settledBill = { ...december, totalCents: 1250 };
  const settledJanuary = {
    ...january,
    charges: { chargeableCents: 0, ambiguous: false },
    payments: [{ ...january.payments[0], amountCents: 1250, type: "FULL_PAYMENT" }],
  };
  const settled = projectCardCommitments(
    [{ ...card, evidence: { ...evidence, bills: [november, settledBill, settledJanuary] }, expenses: [paid] }],
    today,
    end,
  );
  assert.equal(
    settled.commitments.some(({ day }) => day === "2026-12-18"),
    false,
  );
  assert.ok(settled.representedInvoices.get(card.id).has("2026-12"));
});
