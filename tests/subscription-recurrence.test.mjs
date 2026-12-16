import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../lib/subscription-recurrence.ts", import.meta.url))],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
});
const { findSubscriptionRecurrences, recurrenceDescriptionKey } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const today = "2026-08-26";
const monthly = ["2026-05-28", "2026-06-28", "2026-07-28"];
const charge = (day, details = {}) => ({
  id: day,
  sourceKind: "card",
  sourceId: "credit-1",
  sourceName: "Travel card",
  merchantId: "merchant-1",
  merchantName: "Acme",
  categoryId: "subscriptions",
  description: "Acme Music",
  day,
  amountCents: 3990,
  ...details,
});
const series = (days, details = {}) => days.map((day) => charge(day, details));

test("uses calendar-month anchors across shorter months and ignores explicit authorization suffixes", () => {
  const days = ["2025-11-30", "2025-12-31", "2026-01-31"];
  const rows = days.map((day, index) => charge(day, { description: `Acme Music - NSU 8100${index}` }));
  const [suggestion] = findSubscriptionRecurrences(rows.toReversed(), "2026-02-01");
  assert.deepEqual(
    {
      ...suggestion,
      id: "stable",
    },
    {
      id: "stable",
      sourceKind: "card",
      sourceId: "credit-1",
      sourceName: "Travel card",
      merchantId: "merchant-1",
      categoryId: "subscriptions",
      name: "Acme Music",
      intervalUnit: "MONTH",
      intervalCount: 1,
      billingDay: 31,
      estimatedNextDay: "2026-02-28",
      amountCents: 3990,
      previousAmountCents: null,
      charges: days.map((day) => ({ id: day, day, amountCents: 3990 })),
    },
  );
  assert.equal(recurrenceDescriptionKey("Acme Music - NSU 12345"), "acme music");
  const [next] = findSubscriptionRecurrences([...rows, charge("2026-02-28")], "2026-03-04");
  assert.equal(next.estimatedNextDay, "2026-03-31");
  assert.equal(next.id, suggestion.id);
});

test("recognizes a supported price change without changing the identity", () => {
  const rows = series(monthly);
  const [original] = findSubscriptionRecurrences(rows, today);
  const [next] = findSubscriptionRecurrences(
    [...rows, charge("2026-08-28", { amountCents: 4490 }), charge("2026-09-28", { amountCents: 4490 })],
    "2026-10-01",
  );
  assert.equal(next.amountCents, 4490);
  assert.equal(next.previousAmountCents, 3990);
  assert.equal(next.estimatedNextDay, "2026-10-28");
  assert.equal(next.id, original.id);
});

test("requires four weekly charges on a consistent weekday with a small settlement tolerance", () => {
  const days = ["2026-08-02", "2026-08-09", "2026-08-17", "2026-08-23"];
  const rows = series(days, { sourceKind: "bank", sourceId: "bank-1", sourceName: "My account" });
  assert.deepEqual(findSubscriptionRecurrences(rows.slice(1), today), []);
  const [suggestion] = findSubscriptionRecurrences(rows, today);
  assert.equal(suggestion.sourceKind, "bank");
  assert.equal(suggestion.intervalUnit, "WEEK");
  assert.equal(suggestion.estimatedNextDay, "2026-08-30");
  assert.equal(suggestion.charges.length, 4);
  assert.deepEqual(
    findSubscriptionRecurrences([...rows, charge("2026-08-25", { ...rows[0], day: "2026-08-25", id: "extra" })], today),
    [],
  );
});

test("groups by payment source and exact description, including separate plans at the same merchant", () => {
  const music = series(monthly);
  const video = monthly.map((day) => charge(day, { id: `other-${day}`, description: "Acme Video" }));
  const differentCard = series(monthly, { sourceId: "credit-2" });
  assert.deepEqual(findSubscriptionRecurrences([...music.slice(0, 2), ...differentCard.slice(2)], today), []);
  const suggestions = findSubscriptionRecurrences([...music, ...video, ...differentCard], today);
  assert.deepEqual(suggestions.map(({ name, sourceId }) => `${name}:${sourceId}`).sort(), [
    "Acme Music:credit-1",
    "Acme Music:credit-2",
    "Acme Video:credit-1",
  ]);
  assert.equal(new Set(suggestions.map(({ id }) => id)).size, 3);
});

test("suppresses ambiguous clusters, inconsistent prices, and inactive schedules", () => {
  const rows = series(monthly);
  assert.equal(findSubscriptionRecurrences([...rows, rows[2]], today).length, 1);
  for (const ambiguous of [
    [...rows, charge(monthly[2], { id: "separate July purchase" })],
    [...rows, { ...rows[1], amountCents: 99 }],
    [...rows.slice(0, 2), charge(monthly[2], { merchantId: "another-merchant" })],
    [...rows.slice(0, 2), charge(monthly[2], { amountCents: 18990 })],
    [rows[0], charge(monthly[1], { amountCents: 4290 }), rows[2]],
  ]) {
    assert.deepEqual(findSubscriptionRecurrences(ambiguous, today), []);
  }
  assert.deepEqual(findSubscriptionRecurrences(rows, "2026-09-01"), []);
  assert.deepEqual(findSubscriptionRecurrences(series(["2026-04-28", "2026-06-28", "2026-07-28"]), today), []);
});

test("excludes installments, transfers, card bill payments, and known subscription charges", () => {
  for (const flags of [
    { isPayment: true },
    { isTransfer: true },
    { isInstallment: true },
    { subscriptionId: "existing" },
  ]) {
    assert.deepEqual(findSubscriptionRecurrences([...series(monthly), charge("2026-04-28", flags)], today), []);
  }
  for (const description of [
    "PIX ENVIADO ACME",
    "PGTO FATURA NUBANK",
    "Pagamento de cartão de crédito",
    "Compra parcelada ACME",
    "Acme 02/12",
    "Acme parcela 3",
    "Débito automático",
  ]) {
    assert.deepEqual(findSubscriptionRecurrences(series(monthly, { description }), today), []);
  }
});

test("detects an annual renewal after three consecutive years without mixing cadence windows", () => {
  const days = ["2024-02-29", "2025-02-28", "2026-02-28"];
  const rows = series(days, { description: "Acme Annual" });
  const [suggestion] = findSubscriptionRecurrences(rows, "2026-04-01");
  assert.equal(suggestion.intervalUnit, "YEAR");
  assert.equal(suggestion.billingDay, 29);
  assert.equal(suggestion.estimatedNextDay, "2027-02-28");
  assert.deepEqual(findSubscriptionRecurrences(rows.slice(1), "2026-04-01"), []);
  assert.deepEqual(
    findSubscriptionRecurrences([...rows, charge("2025-02-27", { description: "Acme Annual" })], "2026-04-01"),
    [],
  );
  assert.deepEqual(
    findSubscriptionRecurrences([rows[0], rows[1], charge("2026-03-02", { description: "Acme Annual" })], "2026-04-01"),
    [],
  );
  const [monthlyAfterAnOlderCharge] = findSubscriptionRecurrences(
    [charge("2025-05-01", { subscriptionId: "previous" }), ...series(monthly)],
    today,
  );
  assert.equal(monthlyAfterAnOlderCharge.intervalUnit, "MONTH");
});

test("rejects malformed, future, non-debit, and insufficient evidence", () => {
  const rows = series(monthly);
  assert.deepEqual(findSubscriptionRecurrences(rows, "2026-02-31"), []);
  assert.deepEqual(findSubscriptionRecurrences([...rows.slice(0, 2), charge("2026-06-31")], today), []);
  assert.deepEqual(findSubscriptionRecurrences([...rows.slice(0, 2), charge("2026-09-28")], today), []);
  assert.deepEqual(findSubscriptionRecurrences(series(monthly, { amountCents: -3990 }), today), []);
  assert.deepEqual(findSubscriptionRecurrences(series(["2023-08-28", "2025-08-28", "2026-08-28"]), "2026-08-30"), []);
});
