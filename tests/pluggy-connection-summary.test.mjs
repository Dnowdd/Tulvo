import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: ["lib/pluggy/connection-summary.ts"],
  absWorkingDir: fileURLToPath(new URL("..", import.meta.url)),
  platform: "node",
  bundle: true,
  write: false,
  format: "esm",
});
const { normalizePluggyConnectionItem, pluggyConsentStatus, readPluggyConnectionItem } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const id = "c0e7dd7e-d46d-4975-9a44-38d3866f8087";
const now = new Date("2026-12-14T15:00:00Z");
const collectedAt = "2026-12-14T09:00:00-03:00";
const item = { id, connector: { name: " Banco  Fictício " }, status: "UPDATED", executionStatus: "SUCCESS" };
const ok = (value) => ({ status: "fulfilled", value });
const rejected = (status) => ({ status: "rejected", reason: { status, providerMessage: "Private provider error" } });
const resource = (type, status, resourceId = type) => ({ type, status, resourceId });
const product = (summary, kind) => summary.products.find((entry) => entry.kind === kind);

test("consent notices count São Paulo calendar days and expiration follows the actual timestamp", () => {
  const beforeMidnight = new Date("2026-12-14T02:50:00Z");
  assert.deepEqual(pluggyConsentStatus("2026-12-14T03:05:00Z", beforeMidnight), {
    consentState: "expiring",
    consentDaysRemaining: 1,
  });
  assert.deepEqual(pluggyConsentStatus("2026-12-14T02:55:00Z", beforeMidnight), {
    consentState: "expiring",
    consentDaysRemaining: 0,
  });
  assert.equal(pluggyConsentStatus("2026-12-14T02:50:00Z", beforeMidnight).consentState, "expired");
  assert.equal(pluggyConsentStatus("2027-01-14T02:45:00Z", beforeMidnight).consentState, "active");
  assert.equal(pluggyConsentStatus(null, beforeMidnight).consentState, "unknown");
});

test("an empty resources response only means no resources were shared when collection was recorded", () => {
  const unknown = normalizePluggyConnectionItem({ id, item: ok(item), resources: ok([]), accounts: ok([]) });
  assert.equal(unknown.resourceSnapshot, "uncollected");
  assert.deepEqual(product(unknown, "bank"), {
    kind: "bank",
    permission: "unknown",
    collection: "empty",
    resources: null,
    count: 0,
  });
  assert.equal(product(unknown, "investment").count, null);

  const confirmed = normalizePluggyConnectionItem({
    id,
    item: ok({ ...item, resourcesCollectedAt: collectedAt }),
    resources: ok([]),
    accounts: ok([]),
  });
  assert.equal(confirmed.resourceSnapshot, "empty");
  assert.equal(confirmed.resourcesCollectedAt, "2026-12-14T12:00:00.000Z");
  assert.ok(confirmed.products.every(({ permission }) => permission === "notShared"));

  const invalid = normalizePluggyConnectionItem({
    id,
    item: ok({ ...item, resourcesCollectedAt: "2026-02-30T09:00:00Z" }),
    resources: ok([]),
  });
  assert.equal(invalid.resourcesCollectedAt, null);
  assert.equal(invalid.resourceSnapshot, "uncollected");
});

test("consent and collection are separate and mixed resource states remain visible", () => {
  const summary = normalizePluggyConnectionItem({
    id,
    item: ok({ ...item, resourcesCollectedAt: collectedAt }),
    resources: ok([
      resource("ACCOUNT", "AVAILABLE", "current-account"),
      resource("ACCOUNT", "AVAILABLE", "current-account"),
      resource("ACCOUNT", "PENDING_AUTHORISATION", "second-account"),
      resource("ACCOUNT", "TEMPORARILY_UNAVAILABLE", "third-account"),
      resource("CREDIT_CARD_ACCOUNT", "UNAVAILABLE"),
      resource("FUND", "TEMPORARILY_UNAVAILABLE"),
      resource("INVOICE_FINANCING", "PENDING_AUTHORISATION"),
    ]),
    accounts: ok([
      { id: "private-card-id", itemId: id, type: "CREDIT", subtype: "CREDIT_CARD", number: "private-card-number" },
    ]),
  });
  assert.equal(summary.resourceSnapshot, "available");
  assert.equal(summary.hasResourcesPendingAuthorization, true);
  assert.deepEqual(product(summary, "bank"), {
    kind: "bank",
    permission: "granted",
    collection: "empty",
    count: 0,
    resources: { available: 1, unavailable: 0, temporarilyUnavailable: 1, pendingAuthorization: 1, unknown: 0 },
  });
  assert.equal(product(summary, "card").permission, "unavailable");
  assert.equal(product(summary, "card").collection, "available");
  assert.equal(product(summary, "card").count, 1);
  assert.equal(product(summary, "investment").permission, "temporarilyUnavailable");
  assert.equal(product(summary, "loan").permission, "pendingAuthorization");
  assert.equal(product(summary, "loan").collection, "unknown");
  assert.equal(product(summary, "loan").count, null);
  for (const privateValue of ["private-card-id", "private-card-number", "current-account", "second-account"]) {
    assert.ok(!JSON.stringify(summary).includes(privateValue));
  }
});

test("an endpoint failure is independent of the other endpoint and does not look like absence", () => {
  const input = { id, item: ok({ ...item, resourcesCollectedAt: collectedAt }) };
  const resourceError = normalizePluggyConnectionItem({
    ...input,
    resources: rejected(502),
    accounts: ok([{ id: "bank", itemId: id, type: "BANK" }]),
  });
  assert.equal(resourceError.resourceSnapshot, "error");
  assert.equal(resourceError.status, "partial");
  assert.equal(product(resourceError, "bank").permission, "unknown");
  assert.equal(product(resourceError, "bank").count, 1);

  const accountsError = normalizePluggyConnectionItem({
    ...input,
    resources: ok([resource("ACCOUNT", "AVAILABLE")]),
    accounts: rejected(502),
  });
  assert.equal(product(accountsError, "bank").permission, "granted");
  assert.equal(product(accountsError, "bank").collection, "error");
  assert.equal(accountsError.status, "partial");
  assert.equal(product(accountsError, "bank").count, null);
  assert.ok(!JSON.stringify(accountsError).includes("Private provider error"));

  const itemMissing = normalizePluggyConnectionItem({ id, item: rejected(404) });
  assert.equal(itemMissing.status, "unavailable");
  const itemError = normalizePluggyConnectionItem({ id, item: rejected(502) });
  assert.equal(itemError.status, "error");
});

test("per-product collection errors preserve returned counts and use only safe warning codes", () => {
  const summary = normalizePluggyConnectionItem({
    id,
    item: ok({
      ...item,
      executionStatus: "PARTIAL_SUCCESS",
      statusDetail: {
        accounts: { isUpdated: true, warnings: [{ code: "004", message: "private details" }] },
        creditCards: { isUpdated: true },
        investments: { isUpdated: false, warnings: [{ code: "INV_001" }] },
      },
    }),
    accounts: ok([
      { id: "bank", itemId: id, type: "BANK" },
      { id: "bank", itemId: id, type: "BANK" },
      { id: "card", itemId: id, type: "CREDIT", subtype: "CREDIT_CARD" },
    ]),
  });
  assert.equal(summary.status, "partial");
  assert.equal(product(summary, "bank").collection, "error");
  assert.equal(product(summary, "bank").count, 1);
  assert.equal(product(summary, "card").collection, "available");
  assert.equal(product(summary, "investment").collection, "error");
  assert.equal(product(summary, "investment").permission, "notShared");
  assert.ok(!JSON.stringify(summary).includes("private details"));
});

test("sanitized connection summaries round-trip through cache without returning unknown fields", () => {
  const summary = normalizePluggyConnectionItem({
    id: id.toUpperCase(),
    item: ok({
      ...item,
      connector: { name: "MeuPluggy", credentials: ["provider-secret"] },
      lastUpdatedAt: collectedAt,
      consentExpiresAt: "2026-12-14T12:00:00-03:00",
    }),
    fallbackInstitution: "  Banco Sul\n ",
    now,
  });
  assert.equal(summary.id, id);
  assert.equal(summary.institution, "Banco Sul");
  assert.equal(summary.providerUpdatedAt, "2026-12-14T12:00:00.000Z");
  assert.equal(summary.status, "reconnect");
  const cache = structuredClone({ ...summary, apiKey: "api-secret" });
  cache.products[0].resourceId = "raw-resource-id";
  assert.deepEqual(readPluggyConnectionItem(cache), summary);
  assert.equal(
    readPluggyConnectionItem({ ...cache, products: [cache.products[0], ...cache.products.slice(0, -1)] }),
    null,
  );
  assert.equal(readPluggyConnectionItem({ ...cache, status: "unexpected" }), null);
});
