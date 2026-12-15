import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "server-only": "",
  "next-intl/server": "export const getTranslations = async () => key => key;",
  "@/lib/ai/crypto": "export const decryptSecret = () => 'fixture-secret';",
  "@/lib/prisma": "export const prisma = { get pluggyLink() { return globalThis.invoiceFixture.link; } };",
  "@/lib/pluggy/connection": `
    export const pluggyAllowedUser = async () => ({ id: "invoice-owner" });
    export const getPluggySources = () => [globalThis.invoiceFixture.source];
  `,
  "@/lib/pluggy/client": `
    export class PluggyError extends Error {}
    export const pluggyApiKey = async () => "fixture-api-key";
    export const pluggyItem = async () => ({status: "UPDATED"});
    export const pluggyGet = (...args) => globalThis.invoiceFixture.request(...args);
  `,
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { refreshPluggyInvoiceData } from "./lib/actions/pluggy-invoice-data";
      export { fetchPluggyInvoiceEvidence } from "./lib/pluggy/invoice-provider";
      export { normalizePluggyCardAuthorizations, pluggyInvoiceCache, readPluggyInvoiceEvidence } from "./lib/pluggy/invoice-evidence";
    `,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
  },
  bundle: true,
  platform: "node",
  write: false,
  format: "esm",
  plugins: [
    {
      name: "invoice-test-stubs",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path }) => {
          const name = path === "./client" ? "@/lib/pluggy/client" : path;
          return Object.hasOwn(stubs, name) ? { path: name, namespace: "invoice-test" } : null;
        });
        builder.onLoad({ filter: /.*/, namespace: "invoice-test" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const {
  fetchPluggyInvoiceEvidence,
  refreshPluggyInvoiceData,
  normalizePluggyCardAuthorizations,
  pluggyInvoiceCache,
  readPluggyInvoiceEvidence,
} = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const itemId = "item";
const accountId = "bank-card";
const bill = { id: "bill", dueDate: "2026-12-15", totalAmount: 30, totalAmountCurrencyCode: "BRL" };
const expense = {
  id: "txn",
  accountId,
  date: "2026-12-11",
  description: "Expense",
  amount: 30,
  currencyCode: "BRL",
  type: "DEBIT",
  status: "POSTED",
  creditCardMetadata: { billId: bill.id },
};

function fixture({ busy = false, changed = false, cursor = null, bills = [bill], extra = [] } = {}) {
  const requests = [];
  const mutations = [];
  const settings = { itemIds: [itemId], clientId: "client", clientSecretEncrypted: "encrypted" };
  let checkedAt;
  globalThis.invoiceFixture = {
    source: { id: accountId, itemId, type: "CREDIT", subtype: "CREDIT_CARD", currencyCode: "BRL" },
    link: {
      findFirst: ({ where, select }) => {
        assert.equal(where.userId, "invoice-owner");
        assert.deepEqual(where.creditCard, { userId: "invoice-owner", archivedAt: null });
        return select.billReconciliationCheckedAt
          ? { billReconciliationCheckedAt: new Date() }
          : { id: "link", itemId, providerAccountId: accountId, bankAccountId: null, creditCardId: "card", settings };
      },
      updateMany: (entry) => {
        const { where, data } = entry;
        assert.deepEqual(where.settings, {
          clientId: "client",
          clientSecretEncrypted: "encrypted",
          itemIds: { has: itemId },
        });
        assert.equal(where.providerAccountId, accountId);
        assert.equal(where.itemId, itemId);
        mutations.push(entry);
        if (data.billReconciliationCheckedAt) {
          checkedAt = data.billReconciliationCheckedAt;
          return { count: busy ? 0 : 1 };
        }
        assert.equal(where.billReconciliationCheckedAt, checkedAt);
        return { count: changed ? 0 : 1 };
      },
    },
    request(path) {
      const url = new URL(path, "https://example.test");
      requests.push(url);
      assert.equal(url.searchParams.get("accountId"), accountId);
      if (url.pathname === "/bills") return { page: 1, totalPages: 1, results: bills };
      return { results: [expense, ...extra], next: url.searchParams.has("after") ? null : cursor };
    },
  };
  return { requests, mutations };
}

test("collects every verified cursor page and ignores injected next-page filters", async () => {
  const { requests } = fixture({ cursor: "?after=encoded%3D&dateFrom=1990-01-01" });
  const result = await fetchPluggyInvoiceEvidence("fixture-api-key", accountId, new AbortController().signal, true);
  assert.equal(result.complete, true);
  assert.equal(result.rows.length, 1);
  assert.equal(requests[2].searchParams.get("after"), "encoded=");
  assert.equal(requests[2].searchParams.has("dateFrom"), false);
});

test("rejects a cursor changing the requested account", async () => {
  fixture({ cursor: "?accountId=another-account&after=encoded" });
  await assert.rejects(
    fetchPluggyInvoiceEvidence("fixture-api-key", accountId, new AbortController().signal, true),
    /cursor/,
  );
});

test("retains tagged purchases but marks coverage partial for unassigned activity before the due date", async () => {
  fixture({ extra: [{ ...expense, id: "unassigned", creditCardMetadata: null }] });
  const result = await fetchPluggyInvoiceEvidence("fixture-api-key", accountId, new AbortController().signal, true);
  assert.equal(result.complete, false);
  assert.deepEqual(
    result.rows.map(({ sourcePluggyId }) => sourcePluggyId),
    [expense.id],
  );
});

test("keeps validated installment metadata and captures posted unbilled installments independently", async () => {
  const first = {
    ...expense,
    id: "first-installment",
    creditCardMetadata: { billId: bill.id, installmentNumber: 1, totalInstallments: 4, purchaseDate: "2026-12-04" },
  };
  const second = {
    ...expense,
    id: "second-installment",
    creditCardMetadata: { installmentNumber: 2, totalInstallments: 4 },
  };
  fixture({
    extra: [
      first,
      second,
      { ...first, creditCardMetadata: second.creditCardMetadata },
      { ...second, id: "pending", status: "PENDING" },
      { ...second, id: "invalid", creditCardMetadata: { installmentNumber: 9, totalInstallments: 4 } },
      { ...second, id: "unknown", status: null },
      { ...second, id: "fee", operationType: "TARIFA" },
    ],
  });
  const result = await fetchPluggyInvoiceEvidence("fixture-api-key", accountId, new AbortController().signal, true);
  assert.deepEqual(result.rows.find(({ sourcePluggyId }) => sourcePluggyId === first.id).installment, {
    number: 1,
    total: 4,
    purchaseDay: "2026-12-04",
  });
  assert.deepEqual(
    result.unbilledInstallments.map(({ sourcePluggyId }) => sourcePluggyId),
    [second.id],
  );
  const scope = { itemId, providerAccountId: accountId };
  assert.deepEqual(readPluggyInvoiceEvidence(pluggyInvoiceCache(scope, result), scope), result);
  const legacy = { ...result };
  delete legacy.unbilledInstallments;
  assert.equal(readPluggyInvoiceEvidence(pluggyInvoiceCache(scope, legacy), scope).unbilledInstallments, undefined);

  fixture({ bills: [], extra: [second] });
  const unbilled = await fetchPluggyInvoiceEvidence("fixture-api-key", accountId, new AbortController().signal, true);
  assert.equal(unbilled.bills.length, 0);
  assert.equal(unbilled.unbilledInstallments.length, 1);
});

test("collects pending and posted purchases on the same card without mixing bill movements", async () => {
  const now = new Date("2026-12-15T12:00:00.000Z");
  const provisional = { ...expense, id: "pending", status: "PENDING", creditCardMetadata: null };
  const posted = { ...expense, id: "posted", creditCardMetadata: null };
  const evidence = normalizePluggyCardAuthorizations(
    [
      provisional,
      posted,
      { ...provisional, id: "refund", type: "CREDIT" },
      { ...provisional, id: "payment", operationType: "PAGAMENTO_FATURA" },
      { ...provisional, id: "planned", date: "2026-12-16" },
      { ...provisional, id: "too-old", date: "2026-09-20" },
      { ...provisional, id: "other-card", accountId: "other" },
    ],
    accountId,
    now,
  );
  assert.deepEqual(
    evidence.rows.map(({ sourcePluggyId }) => sourcePluggyId),
    ["pending"],
  );
  assert.deepEqual(
    evidence.posted.map(({ sourcePluggyId }) => sourcePluggyId),
    ["posted"],
  );
  assert.equal(evidence.complete, false);
  const scope = { itemId, providerAccountId: accountId };
  const legacy = { collectedAt: now.toISOString(), complete: true, bills: [], rows: [] };
  assert.equal(readPluggyInvoiceEvidence(pluggyInvoiceCache(scope, legacy), scope).pending, undefined);
  assert.deepEqual(
    readPluggyInvoiceEvidence(pluggyInvoiceCache(scope, { ...legacy, pending: evidence }), scope).pending,
    evidence,
  );
});

test("persists the terminal only and leaves conflicting card origins unidentified", async () => {
  const fullNumber = "4111111111110123";
  const withOrigin = {
    ...expense,
    id: "origin",
    creditCardMetadata: { billId: bill.id, cardNumber: fullNumber },
  };
  const conflicting = { ...withOrigin, id: "unknown-origin" };
  fixture({
    extra: [
      withOrigin,
      conflicting,
      { ...conflicting, creditCardMetadata: { billId: bill.id, cardNumber: "**** 9998" } },
    ],
  });
  const evidence = await fetchPluggyInvoiceEvidence("fixture-api-key", accountId, new AbortController().signal, true);
  const scope = { itemId, providerAccountId: accountId };
  const snapshot = pluggyInvoiceCache(scope, evidence);
  assert.equal(JSON.stringify(snapshot).includes(fullNumber), false);
  assert.equal(snapshot.complete, true);
  const cached = readPluggyInvoiceEvidence(snapshot, scope);
  assert.equal(cached.rows.find(({ sourcePluggyId }) => sourcePluggyId === withOrigin.id).cardLast4, "0123");
  assert.equal(cached.rows.find(({ sourcePluggyId }) => sourcePluggyId === conflicting.id).cardLast4, undefined);
});

test("claims before collecting and declines publishing evidence after a source race", async () => {
  const racing = fixture({ changed: true });
  assert.deepEqual(await refreshPluggyInvoiceData({ cardId: "card" }), { ok: false, error: "unavailable" });
  assert.equal(racing.mutations[1].data.billReconciliationSnapshot.rows.length, 1);

  const busy = fixture({ busy: true });
  const result = await refreshPluggyInvoiceData({ cardId: "card" });
  assert.equal(result.ok, false);
  assert.equal(result.error, "busy");
  assert.ok(Date.parse(result.retryAt) > Date.now());
  assert.equal(busy.requests.length, 0);
});
