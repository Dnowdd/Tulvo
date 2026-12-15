import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "next/cache": "export const revalidatePath = (...args) => globalThis.renewalFixture.revalidate(...args);",
  "@/lib/ai/crypto": "export const decryptSecret = () => 'test-only';",
  "@/lib/generated/prisma/client": "export const Prisma = { DbNull: null };",
  "@/lib/prisma": "export const prisma = new Proxy({}, { get: (_, key) => globalThis.renewalFixture.prisma[key] });",
  "@/lib/pluggy/client": `
    export class PluggyError extends Error {}
    export const pluggyApiKey = (...args) => globalThis.renewalFixture.authorize(...args);
    export const pluggyGet = (...args) => globalThis.renewalFixture.get(...args);
  `,
  "@/lib/pluggy/connection": `
    export const pluggyAllowedUser = () => globalThis.renewalFixture.user;
    export const pluggyAccountLast4 = ({ number }) => number.slice(-4);
    export const getPluggySources = (...args) => globalThis.renewalFixture.accounts(...args);
  `,
  "@/lib/pluggy/savings-data": `
    export const fetchPluggySavingsInvestments = (...args) => globalThis.renewalFixture.investments(...args);
  `,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../lib/actions/pluggy-renewal.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "pluggy-renewal-stubs",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path }) =>
          Object.hasOwn(stubs, path) ? { path, namespace: "renewal" } : null,
        );
        builder.onLoad({ filter: /.*/, namespace: "renewal" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { previewPluggyRenewal, replacePluggyConnection } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const oldItemId = "11000000-0000-4000-8000-000000000001";
const newItemId = "11000000-0000-4000-8000-000000000002";
const otherItemId = "11000000-0000-4000-8000-000000000003";
const bankId = "11000000-0000-4000-8000-000000000004";
const cardId = "11000000-0000-4000-8000-000000000005";
const oldInvestment = `${oldItemId}:investment-id`;
const newInvestment = `${newItemId}:investment-id`;
const ids = { oldItemId, newItemId };
const mappings = [
  { linkId: "bank-link", sourceId: bankId },
  { linkId: "card-link", sourceId: cardId },
  { linkId: oldInvestment, sourceId: newInvestment },
];

function fixture() {
  const requests = [];
  const writes = [];
  const revalidated = [];
  const syncedAt = new Date("2026-12-14T11:00:00.000Z");
  const settings = {
    clientId: "fixture-client",
    clientSecretEncrypted: "fixture-ciphertext",
    itemIds: [oldItemId, otherItemId],
    connectionsSnapshot: null,
    savingsSnapshot: null,
    links: [
      {
        id: "bank-link",
        providerAccountId: "old-bank-source",
        itemId: oldItemId,
        name: "Savings 1234567890",
        bankAccount: { name: "My account", userId: "owner" },
        lastSyncedAt: syncedAt,
      },
      {
        id: "card-link",
        providerAccountId: "old-card-source",
        itemId: oldItemId,
        name: "Visa",
        creditCard: { name: "My card", userId: "owner" },
        pendingReview: { kind: "card", rows: [], initialReviewed: "2026-12-10" },
        lastSyncedAt: syncedAt,
      },
    ],
    savingsLinks: [
      {
        itemId: oldItemId,
        investmentId: oldInvestment,
        investmentName: "RDB",
        cofrinho: { name: "Trips", userId: "owner" },
      },
    ],
  };
  const response = { id: newItemId, status: "UPDATED", executionStatus: "SUCCESS" };
  const context = {
    user: { id: "owner" },
    authorize(clientId, secret) {
      assert.equal(clientId, settings.clientId);
      assert.equal(secret, "test-only");
      return "fixture-key";
    },
    get(path, apiKey) {
      assert.equal(path, `/items/${newItemId}`);
      assert.equal(apiKey, "fixture-key");
      requests.push("item");
      return Promise.resolve(response);
    },
    accounts(connection) {
      assert.deepEqual(connection, { apiKey: "fixture-key", itemIds: [newItemId] });
      requests.push("accounts");
      return [
        { id: bankId, type: "BANK", name: "Savings 1234567890", number: "1234567890" },
        {
          id: cardId,
          type: "CREDIT",
          subtype: "CREDIT_CARD",
          name: "Visa 4444333322221111",
          number: "4444333322221111",
        },
      ];
    },
    investments(apiKey, itemId) {
      assert.equal(apiKey, "fixture-key");
      assert.equal(itemId, newItemId);
      requests.push("investments");
      return [{ id: newInvestment, name: "RDB", balance: 50, kind: "fixedIncome" }];
    },
    revalidate: (...params) => revalidated.push(params),
    prisma: {
      pluggySettings: {
        findUnique({ where }) {
          assert.equal(where.userId, "owner");
          return structuredClone(settings);
        },
      },
      async $transaction(fn, options) {
        assert.equal(options.isolationLevel, "Serializable");
        return fn({
          pluggySettings: {
            findUnique: this.pluggySettings.findUnique,
            update: (data) => writes.push(["settings", data]),
          },
          pluggyLink: { update: (data) => writes.push(["link", data]) },
          pluggySavingsLink: { update: (data) => writes.push(["savings", data]) },
        });
      },
    },
  };
  globalThis.renewalFixture = context;
  return { context, settings, response, requests, writes, revalidated, syncedAt };
}

test("a renewal preview verifies the new Item and masks the provider account numbers without mutating links", async () => {
  const { requests, writes, response } = fixture();
  const preview = await previewPluggyRenewal(ids);
  assert.ok(preview.ok);
  assert.deepEqual(requests, ["item", "accounts", "investments"]);
  assert.deepEqual(writes, []);
  assert.equal(preview.data.links[0].currentName, "Savings ••••");
  assert.equal(preview.data.sources[0].number, "•••• 7890");
  assert.equal(preview.data.sources[1].name, "Visa ••••");
  assert.ok(!JSON.stringify(preview).includes("fixture-key"));
  response.id = otherItemId;
  assert.deepEqual(await previewPluggyRenewal(ids), { ok: false, error: "connectionNotReady" });
  assert.deepEqual(requests, ["item", "accounts", "investments", "item"]);
});

test("renewal refuses pending review, unowned links, duplicate destinations, and changed settings", async () => {
  const { context, settings, requests, writes } = fixture();
  settings.links[0].pendingReview = {
    kind: "bank",
    rows: [{ date: "2026-12-10", amountCents: 50, description: "Example", detail: null, externalId: "old" }],
  };
  assert.deepEqual(await previewPluggyRenewal(ids), { ok: false, error: "pendingReview" });
  delete settings.links[0].pendingReview;
  settings.links[0].bankAccount.userId = "other-user";
  assert.deepEqual(await previewPluggyRenewal(ids), { ok: false, error: "unavailable" });
  assert.deepEqual(requests, []);
  settings.links[0].bankAccount.userId = "owner";

  assert.deepEqual(await replacePluggyConnection({ ...ids, mappings: [...mappings, mappings[0]] }), {
    ok: false,
    error: "invalidMapping",
  });
  const originalTransaction = context.prisma.$transaction;
  context.prisma.$transaction = function (...params) {
    settings.itemIds = [oldItemId];
    return originalTransaction.apply(this, params);
  };
  assert.deepEqual(await replacePluggyConnection({ ...ids, mappings }), { ok: false, error: "changed" });
  assert.deepEqual(writes, []);
});

test("replacement preserves existing destinations and cursors and stages the next bank and card data for review", async () => {
  const { writes, revalidated, syncedAt } = fixture();
  assert.deepEqual(await replacePluggyConnection({ ...ids, mappings }), { ok: true });
  const [bank, card, savings, settings] = writes.map(([, write]) => write);
  assert.deepEqual(bank.where, { id: "bank-link", userId: "owner", itemId: oldItemId });
  assert.equal(bank.data.providerAccountId, bankId);
  assert.equal(card.data.providerAccountId, cardId);
  for (const { data } of [bank, card]) {
    assert.equal(data.itemId, newItemId);
    assert.equal(data.lastAttemptAt, null);
    assert.equal(data.lastResult.windowAnchorAt, syncedAt.toISOString());
    assert.ok(!Object.hasOwn(data, "lastSyncedAt"));
    assert.ok(!Object.hasOwn(data, "autoSync"));
    assert.ok(!Object.hasOwn(data, "autoImportCard"));
    assert.ok(!Object.hasOwn(data, "importFrom"));
  }
  assert.deepEqual(bank.data.pendingReview, { kind: "bank", rows: [], initial: true });
  assert.deepEqual(card.data.pendingReview, { kind: "card", rows: [] });
  assert.equal(savings.where.userId_itemId_investmentId.investmentId, oldInvestment);
  assert.equal(savings.data.investmentId, newInvestment);
  assert.deepEqual(settings.data.itemIds, [newItemId, otherItemId]);
  assert.equal(settings.data.connectionsSnapshot.items[0].id, newItemId);
  assert.deepEqual(revalidated, [["/", "layout"]]);
});
