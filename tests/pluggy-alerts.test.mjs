import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/alerts.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
});
const { buildPluggyAlerts, oldPluggyReview } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const now = new Date("2026-12-15T02:00:00.000Z");
const day = "2026-12-14";
const itemId = "11000000-0000-4000-8000-000000000001";
const otherItemId = "11000000-0000-4000-8000-000000000002";
const offItemId = "11000000-0000-4000-8000-000000000003";

function diagnostic(...items) {
  return {
    enabled: true,
    configured: true,
    checkedAt: "2026-12-14T12:00:00.000Z",
    items: items.map((item) => ({ status: "ready", institution: "My Bank", links: [], ...item })),
  };
}

function bank(overrides = {}) {
  return {
    id: "bank-link",
    itemId,
    name: "Provider label",
    bankAccountId: "local-bank",
    creditCardId: null,
    lastError: null,
    lastSyncIssue: null,
    oldReview: null,
    balanceComparison: {
      status: "comparable",
      basis: "available",
      bank: { day, availableCents: 900 },
      local: { day, cents: 1_000 },
      differenceCents: -100,
    },
    ...overrides,
  };
}

function card(bills, updatedAt = "2026-12-14T11:00:00.000Z", status = "available") {
  return {
    id: "card-link",
    itemId,
    name: "Provider card",
    bankAccountId: null,
    creditCardId: "local-card",
    cardSnapshot: {
      account: { status: "available", data: { dueDate: day } },
      bills: { status, updatedAt, data: bills },
    },
  };
}

test("consent alerts deduplicate a connection and prefer current diagnostics over old link errors", () => {
  const reconnect = bank({ lastSyncIssue: "reconnect", lastAttemptAt: "2026-12-14T11:00:00.000Z" });
  const secondLink = { ...card([]), lastSyncIssue: "reconnect", lastAttemptAt: "2026-12-14T11:00:00.000Z" };
  const beforeExpiry = "2026-12-17T00:10:00.000Z";
  const alerts = buildPluggyAlerts(
    diagnostic({ id: itemId, status: "unchecked" }, { id: otherItemId, consentExpiresAt: beforeExpiry }),
    [reconnect, secondLink],
    now,
  );
  assert.deepEqual(alerts.consents, [
    {
      itemId,
      institution: "My Bank",
      state: "reconnect",
      expiresAt: null,
      daysRemaining: null,
      href: `#pluggy-connection-${itemId}`,
    },
    {
      itemId: otherItemId,
      institution: "My Bank",
      state: "expiring",
      expiresAt: beforeExpiry,
      daysRemaining: 2,
      href: `#pluggy-connection-${otherItemId}`,
    },
  ]);
  assert.deepEqual(alerts.balances, []);
  assert.deepEqual(buildPluggyAlerts(diagnostic({ id: itemId }), [reconnect], now).consents, []);
  const later = { ...reconnect, lastAttemptAt: "2026-12-14T13:00:00.000Z" };
  assert.equal(buildPluggyAlerts(diagnostic({ id: itemId }), [later], now).consents[0].state, "reconnect");
  assert.equal(buildPluggyAlerts(null, [reconnect, secondLink], now).consents.length, 1);
  const expired = buildPluggyAlerts(diagnostic({ id: itemId, consentExpiresAt: now.toISOString() }), [], now);
  assert.equal(expired.consents[0].state, "reconnect");
});

test("balance alerts need a fresh comparable nonzero available balance for a configured active destination", () => {
  const linked = diagnostic({ id: itemId, links: [{ id: "bank-link", name: "Main account" }] });
  const account = bank();
  const alerts = buildPluggyAlerts(linked, [account], now);
  assert.deepEqual(alerts.balances, [
    { linkId: "bank-link", name: "Main account", amountCents: -100, href: "/contas#conta-local-bank" },
  ]);
  for (const overrides of [
    { itemId: offItemId },
    { lastSyncIssue: "partial" },
    { lastError: "stale" },
    { balanceComparison: { ...account.balanceComparison, status: "different_dates" } },
    { balanceComparison: { ...account.balanceComparison, status: "local_future_entries" } },
    { balanceComparison: { ...account.balanceComparison, bank: { day: "2026-12-13" } } },
    { balanceComparison: { ...account.balanceComparison, differenceCents: 0 } },
  ]) {
    assert.deepEqual(buildPluggyAlerts(linked, [{ ...account, ...overrides }], now).balances, []);
  }
  assert.deepEqual(buildPluggyAlerts({ ...linked, enabled: false }, [account], now).balances, []);
});

test("fresh posted bill snapshots alert on amount and due date without inferring payment status", () => {
  const bills = [
    { id: "provider-today", dueDate: day, total: 11, payment: "full" },
    { id: "provider-late", dueDate: "2026-12-21", total: 120.22, payment: null },
    { id: "provider-far", dueDate: "2026-12-22", total: 10 },
    { id: "provider-past", dueDate: "2026-12-13", total: 10 },
    { id: "provider-zero", dueDate: "2026-12-18", total: 0 },
    { id: "provider-credit", dueDate: "2026-12-18", total: -50 },
  ];
  const linked = diagnostic({ id: itemId, links: [{ id: "card-link", name: "Main card" }] });
  const result = buildPluggyAlerts(linked, [card(bills)], now);
  assert.deepEqual(result.bills, [
    {
      id: "card-link-2026-12-14-0",
      linkId: "card-link",
      name: "Main card",
      dueDay: day,
      totalCents: 1_100,
      href: "/cartoes#cartao-local-card",
    },
    {
      id: "card-link-2026-12-21-1",
      linkId: "card-link",
      name: "Main card",
      dueDay: "2026-12-21",
      totalCents: 12_022,
      href: "/cartoes#cartao-local-card",
    },
  ]);
  assert.ok(!JSON.stringify(result).includes("provider-"));
  assert.deepEqual(buildPluggyAlerts(linked, [card(bills, "2026-12-14T01:59:00.000Z")], now).bills, []);
  assert.deepEqual(buildPluggyAlerts(linked, [card(bills, "2026-12-15T02:01:00.000Z")], now).bills, []);
  assert.deepEqual(buildPluggyAlerts(linked, [card(bills, now.toISOString(), "error")], now).bills, []);
  assert.deepEqual(buildPluggyAlerts(linked, [card([])], now).bills, []);
});

test("review alerts count unique and unambiguously old rows and keep reviews available during reconnection", () => {
  const oldReview = oldPluggyReview(
    [
      { externalId: "old", date: "2026-12-07" },
      { externalId: "old", date: "2026-12-07" },
      { externalId: "oldest", date: "2026-12-05" },
      { externalId: "new", date: "2026-12-08" },
      { externalId: "invalid", date: "2026-02-30" },
      { externalId: "ambiguous", date: "2026-12-04" },
      { externalId: "ambiguous", date: "2026-12-06" },
    ],
    day,
  );
  assert.deepEqual(oldReview, { count: 2, oldestDay: "2026-12-05" });
  const reconnect = diagnostic({ id: itemId, status: "reconnect" });
  const { reviews } = buildPluggyAlerts(reconnect, [bank({ oldReview }), { ...card([]), oldReview }], now);
  assert.deepEqual(
    reviews.map(({ kind, count, href }) => ({ kind, count, href })),
    [
      { kind: "bank", count: 2, href: "/open-finance/review#pluggy-review-bank-link" },
      { kind: "card", count: 2, href: "/open-finance/review?from=cards#pluggy-review-card-link" },
    ],
  );
});
