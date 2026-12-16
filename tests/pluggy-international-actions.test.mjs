import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "next/cache": "export const revalidatePath = () => {};",
  "next-intl/server": "export const getTranslations = async () => key => key;",
  "@/lib/ai/crypto": "export const decryptSecret = () => 'mock';",
  "@/lib/pluggy/connection": "export const pluggyAllowedUser = async () => ({ id: 'owner' });",
  "@/lib/pluggy/client": `
    export class PluggyError extends Error {};
    export const pluggyApiKey = () => 'mock';
    export const pluggyItem = () => globalThis.internationalFixture.item;
  `,
  "@/lib/pluggy/international": `
    export const fetchInternationalAccounts = (_, id, from) => globalThis.internationalFixture.fetch(id, from);
    export const readInternationalAccount = (value, id) => value?.itemId === id ? value : null;
  `,
  "@/lib/prisma": `export const prisma = new Proxy({}, {get: (_, key) => globalThis.internationalFixture.db[key]});`,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../lib/actions/pluggy-international.ts", import.meta.url))],
  bundle: true,
  platform: "node",
  write: false,
  format: "esm",
  plugins: [
    {
      name: "international-action-stubs",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path }) =>
          Object.hasOwn(stubs, path) ? { path, namespace: "fixture" } : null,
        );
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const actions = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const owner = "owner";
const itemId = "a0000000-0000-0000-0000-000000000001";
const otherId = "00000000-0000-0000-0000-000000000002";
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const account = {
  id: `${itemId}:a`,
  itemId,
  name: "USD account",
  currency: "USD",
  balance: 140.32,
  transactionsPartial: false,
  transactions: [{ id: "original", day: today }],
};

function fixture({
  stale = false,
  lostClaim = false,
  expired = false,
  partial = false,
  providerAccounts = [account],
  formerClient = false,
  itemIds = [itemId],
} = {}) {
  const date = new Date(Date.now() - (stale ? 26 * 3600_000 : 500));
  const observedAt = date.toISOString();
  const writes = [];
  const removals = [];
  const rates = new Map([["EUR", { currency: "EUR", updatedAt: date }]]);
  let snapshot = {
    version: 1,
    checkedAt: observedAt,
    clientId: formerClient ? "former" : "current",
    items: [
      { itemId, status: "ready", name: "Bank", collectedAt: observedAt, accounts: [{ ...account, observedAt }] },
      {
        itemId: otherId,
        status: "ready",
        name: "Unconfigured",
        collectedAt: observedAt,
        accounts: [{ ...account, itemId: otherId, currency: "EUR", observedAt }],
      },
    ],
  };
  let claim;
  let fetches = 0;
  const db = {
    pluggySettings: {
      findUnique: ({ where }) => {
        assert.equal(where.userId, owner);
        return {
          clientId: "current",
          clientSecretEncrypted: "encrypted",
          itemIds,
          internationalSnapshot: snapshot,
          internationalRates: [],
        };
      },
      updateManyAndReturn: ({ where, data }) => {
        assert.equal(where.userId, owner);
        assert.equal(where.clientSecretEncrypted, "encrypted");
        assert.deepEqual(where.itemIds, { equals: itemIds });
        claim = data.internationalCheckedAt;
        return [{ internationalSnapshot: snapshot }];
      },
      updateMany: ({ where, data }) => {
        assert.equal(where.userId, owner);
        assert.equal(where.clientId, "current");
        assert.equal(where.clientSecretEncrypted, "encrypted");
        assert.equal(where.internationalCheckedAt, claim);
        assert.deepEqual(where.itemIds, { equals: itemIds });
        if (lostClaim) return { count: 0 };
        snapshot = data.internationalSnapshot;
        return { count: 1 };
      },
    },
    pluggyInternationalRate: {
      findUnique: ({ where: { userId_currency } }) => {
        assert.equal(userId_currency.userId, owner);
        return rates.get(userId_currency.currency) ?? null;
      },
      create: ({ data }) => {
        assert.equal(data.userId, owner);
        assert.equal(rates.has(data.currency), false);
        rates.set(data.currency, data);
        writes.push(data);
      },
      updateMany: ({ where, data }) => {
        assert.equal(where.userId, owner);
        if (rates.get(where.currency)?.updatedAt.getTime() !== where.updatedAt.getTime()) return { count: 0 };
        rates.set(where.currency, { ...data, currency: where.currency });
        writes.push(data);
        return { count: 1 };
      },
      deleteMany: ({ where }) => {
        assert.equal(where.userId, owner);
        if (rates.get(where.currency)?.updatedAt.getTime() !== where.updatedAt.getTime()) return { count: 0 };
        rates.delete(where.currency);
        removals.push(where.currency);
        return { count: 1 };
      },
    },
    $transaction: (operation, options) => {
      assert.equal(options.isolationLevel, "Serializable");
      return operation(db);
    },
  };
  globalThis.internationalFixture = {
    db,
    item: { status: expired ? "LOGIN_ERROR" : "UPDATED" },
    fetch: (id, from) => {
      assert.equal(id, itemId);
      assert.equal(Date.parse(today) - Date.parse(from), 89 * 86_400_000);
      fetches++;
      return { accounts: providerAccounts, partial };
    },
  };
  return { writes, removals, observedAt, snapshot: () => snapshot, fetches: () => fetches };
}

test("accepts a manual quote only for the user's observed currency, and lets the owner clear old quotes", async () => {
  const state = fixture();
  assert.deepEqual(await actions.savePluggyInternationalRate({ currency: "USD", rate: 5.31, quotedOn: today }), {
    ok: true,
  });
  assert.equal(state.writes[0].rate, "5.31000000");
  assert.deepEqual(
    await actions.savePluggyInternationalRate({
      currency: "EUR",
      rate: 5.31,
      quotedOn: today,
      expectedUpdatedAt: state.observedAt,
    }),
    { ok: true },
  );
  const eurUpdatedAt = state.writes[1].updatedAt.toISOString();
  assert.deepEqual(await actions.savePluggyInternationalRate({ currency: "GBP", rate: 6, quotedOn: today }), {
    ok: false,
    error: "unavailable",
  });
  assert.deepEqual(await actions.savePluggyInternationalRate({ currency: "USD", rate: 5.31, quotedOn: "9999-01-01" }), {
    ok: false,
    error: "rate",
  });
  assert.deepEqual(await actions.savePluggyInternationalRate({ currency: "USD", rate: Infinity, quotedOn: today }), {
    ok: false,
    error: "rate",
  });
  assert.deepEqual(
    await actions.savePluggyInternationalRate({ currency: "EUR", rate: null, expectedUpdatedAt: eurUpdatedAt }),
    { ok: true },
  );
  assert.deepEqual(state.removals, ["EUR"]);
  fixture({ formerClient: true });
  assert.deepEqual(await actions.savePluggyInternationalRate({ currency: "USD", rate: 5.31, quotedOn: today }), {
    ok: false,
    error: "unavailable",
  });
});

test("rejects an update or removal from an older rate editor tab", async () => {
  const state = fixture();
  assert.deepEqual(
    await actions.savePluggyInternationalRate({
      currency: "USD",
      rate: 5.31,
      quotedOn: today,
      expectedUpdatedAt: null,
    }),
    { ok: true },
  );
  const first = state.writes[0].updatedAt.toISOString();
  assert.deepEqual(
    await actions.savePluggyInternationalRate({
      currency: "USD",
      rate: 5.4,
      quotedOn: today,
      expectedUpdatedAt: first,
    }),
    { ok: true },
  );
  assert.deepEqual(
    await actions.savePluggyInternationalRate({ currency: "USD", rate: 6, quotedOn: today, expectedUpdatedAt: first }),
    { ok: false, error: "changed" },
  );
  assert.deepEqual(
    await actions.savePluggyInternationalRate({ currency: "USD", rate: null, expectedUpdatedAt: first }),
    { ok: false, error: "changed" },
  );
  assert.deepEqual(state.removals, []);
});

test("preserves a known balance as stale across partial observations and keeps newer transaction evidence", async () => {
  fixture({
    partial: true,
    providerAccounts: [
      { ...account, balance: null, transactionsPartial: true, transactions: [{ id: "new", day: today }] },
    ],
  });
  assert.deepEqual(await actions.refreshPluggyInternational(), { ok: true });
  const loaded = await actions.loadPluggyInternational();
  assert.equal(loaded.data.items.length, 1);
  const found = loaded.data.items[0].accounts[0];
  assert.equal(loaded.data.items[0].status, "partial");
  assert.equal(found.stale, true);
  assert.equal(found.balance, 140.32);
  assert.deepEqual(
    found.transactions.map(({ id }) => id),
    ["new", "original"],
  );
});

test("retains an older balance when a complete response omits only the balance", async () => {
  fixture({ providerAccounts: [{ ...account, balance: null, transactions: [{ id: "current", day: today }] }] });
  assert.deepEqual(await actions.refreshPluggyInternational(), { ok: true });
  const { items } = (await actions.loadPluggyInternational()).data;
  assert.equal(items[0].status, "partial");
  assert.equal(items[0].accounts[0].stale, true);
  assert.equal(items[0].accounts[0].balance, 140.32);
  assert.equal(items[0].accounts[0].transactionsPartial, false);
  assert.deepEqual(
    items[0].accounts[0].transactions.map(({ id }) => id),
    ["current"],
  );
});

test("retains historical values after lost consent and rejects publication after settings change", async () => {
  const expired = fixture({ expired: true });
  assert.deepEqual(await actions.refreshPluggyInternational(), { ok: false, error: "reconnect" });
  assert.equal(expired.fetches(), 0);
  const data = (await actions.loadPluggyInternational()).data;
  assert.equal(data.items[0].accounts[0].stale, true);
  const changed = fixture({ lostClaim: true });
  const previous = changed.snapshot();
  assert.deepEqual(await actions.refreshPluggyInternational(), { ok: false, error: "changed" });
  assert.equal(changed.snapshot(), previous);
});

test("fetches a connection once when its configured UUID appears in two letter cases", async () => {
  const state = fixture({ itemIds: [itemId, itemId.toUpperCase()] });
  assert.deepEqual(await actions.refreshPluggyInternational(), { ok: true });
  assert.equal(state.fetches(), 1);
  assert.deepEqual(
    state.snapshot().items.map((item) => item.itemId),
    [itemId],
  );
});
