import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "next/cache": "export const revalidatePath = () => {};",
  "next-intl/server": "export const getTranslations = async () => key => key;",
  "@/lib/ai/crypto": "export const decryptSecret = () => 'mock';",
  "@/lib/pluggy/client": `
    export class PluggyError extends Error {};
    export const pluggyApiKey = () => 'mock';
    export const pluggyItem = (_, id) => globalThis.loanFixture.item(id);
  `,
  "@/lib/pluggy/connection": "export const pluggyAllowedUser = async () => ({ id: 'owner' });",
  "@/lib/pluggy/loans": `
    export const fetchPluggyLoans = (_, id) => globalThis.loanFixture.fetch(id);
    export const readPluggyLoan = (value, itemId) => value?.itemId === itemId && value.id ? value : null;
  `,
  "@/lib/prisma": `
    export const prisma = new Proxy({ $transaction: (work, options) => globalThis.loanFixture.run(work, options) },
      {get: (target, key) => key in target ? target[key] : globalThis.loanFixture.db[key]});
  `,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../lib/actions/pluggy-loans.ts", import.meta.url))],
  bundle: true,
  platform: "node",
  write: false,
  format: "esm",
  plugins: [
    {
      name: "loan-action-stubs",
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

const itemId = "00000000-0000-0000-0000-000000000001";
const loan = {
  id: `${itemId}:00000000-0000-0000-0000-000000000011`,
  itemId,
  name: "Contract account",
  kind: "LOAN",
  outstandingCents: 2000,
  contractAmountCents: 4000,
  installments: { total: 4, paid: 2, due: 2, pastDue: 0 },
  payments: [],
  irregularPayments: [],
};
const debtId = "debt-owner";
const loanId = loan.id;

function fixture({
  kind = "A_PAGAR",
  settledAt = null,
  oldClient = false,
  reconnect = false,
  reserved = false,
  providerLoans = [loan],
  linkedLoanId = null,
  publishedAfterRotation = false,
  age = 25,
  itemStatus = "UPDATED",
} = {}) {
  const observedAt = new Date(Date.now() - age).toISOString();
  let snapshot = {
    version: 1,
    clientId: "current",
    checkedAt: observedAt,
    items: [
      { itemId, name: "Institution", status: "ready", collectedAt: observedAt, loans: [{ ...loan, observedAt }] },
    ],
  };
  let claim;
  let linked = linkedLoanId
    ? {
        debtId,
        loanId: linkedLoanId,
        itemId,
        clientId: oldClient ? "former" : "current",
        loanSnapshot: loan,
        lastObservedAt: new Date(observedAt),
      }
    : null;
  const writes = [];
  let fetches = 0;
  const db = {
    pluggySettings: {
      findUnique: ({ where }) => {
        assert.equal(where.userId, "owner");
        return {
          itemIds: [itemId],
          clientId: "current",
          clientSecretEncrypted: "mock",
          loansSnapshot: snapshot,
          loanLinks: linked ? [linked] : [],
          links: [],
        };
      },
      updateManyAndReturn: ({ where, data }) => {
        assert.deepEqual(where.itemIds, { equals: [itemId] });
        assert.equal(where.clientId, "current");
        claim = data.loansCheckedAt;
        return [{ loansSnapshot: snapshot }];
      },
      updateMany: ({ where, data }) => {
        assert.equal(where.loansCheckedAt, claim);
        assert.equal(where.clientSecretEncrypted, "mock");
        assert.deepEqual(where.itemIds, { equals: [itemId] });
        if (publishedAfterRotation) return { count: 0 };
        snapshot = data.loansSnapshot;
        return { count: 1 };
      },
    },
    debt: {
      findFirst: ({ where }) => {
        assert.deepEqual(where, { userId: "owner", id: debtId });
        return { kind, settledAt };
      },
    },
    pluggyLoanLink: {
      findFirst: ({ where }) => {
        assert.equal(where.clientId, "current");
        assert.equal(where.userId, "owner");
        return reserved ? { debtId: "other-existing-owner-debt" } : null;
      },
      findMany: ({ where }) => {
        assert.equal(where.clientId, "current");
        return linked?.clientId === "current" ? [linked] : [];
      },
      updateMany: ({ where, data }) => {
        assert.equal(where.userId, "owner");
        assert.equal(where.debtId, debtId);
        linked = { ...linked, ...data };
        return { count: 1 };
      },
      findUnique: ({ where }) => {
        assert.deepEqual(where, { debtId_userId: { debtId, userId: "owner" } });
        return linked && { clientId: linked.clientId, itemId: linked.itemId, loanId: linked.loanId };
      },
      create: ({ data }) => {
        assert.equal(linked, null);
        writes.push(data);
        linked = data;
      },
      deleteMany: ({ where }) => {
        assert.deepEqual(where, { debtId, userId: "owner", clientId: linked.clientId, itemId, loanId: linked.loanId });
        linked = null;
      },
    },
  };
  globalThis.loanFixture = {
    db,
    item: () => ({ status: reconnect ? "LOGIN_ERROR" : itemStatus, connector: { name: "Institution" } }),
    fetch: () => {
      fetches++;
      return { loans: providerLoans, partial: true };
    },
    run: (operation, options) => {
      assert.equal(options.isolationLevel, "Serializable");
      return operation(db);
    },
  };
  return { writes, snapshot: () => snapshot, linked: () => linked, fetches: () => fetches };
}

test("only links fresh contracts to owned, unsettled payables, while existing links may be removed after settling", async () => {
  const state = fixture();
  assert.equal((await actions.loadPluggyLoans()).data.items[0].loans[0].canLink, true);
  assert.deepEqual(await actions.updatePluggyLoanLink({ loanId, debtId }), { ok: true });
  assert.deepEqual(await actions.updatePluggyLoanLink({ loanId, debtId }), { ok: true });
  assert.equal(state.writes.length, 1);
  assert.equal(state.writes[0].loanSnapshot.outstandingCents, 2000);
  fixture({ kind: "A_RECEBER" });
  assert.deepEqual(await actions.updatePluggyLoanLink({ loanId, debtId }), { ok: false, error: "unavailable" });
  const settled = fixture({ settledAt: new Date(), linkedLoanId: loanId });
  assert.deepEqual(await actions.updatePluggyLoanLink({ loanId, debtId }), { ok: false, error: "unavailable" });
  const { version } = (await actions.loadPluggyLoans()).data.links[0];
  assert.deepEqual(await actions.updatePluggyLoanLink({ loanId: null, debtId, version }), { ok: true });
  assert.deepEqual(await actions.updatePluggyLoanLink({ loanId: null, debtId, version }), { ok: true });
  assert.equal(settled.linked(), null);
  fixture({ reserved: true });
  assert.deepEqual(await actions.updatePluggyLoanLink({ loanId, debtId }), { ok: false, error: "linkedElsewhere" });
});

test("partial reads and failed consent keep available loan amounts with a stale label", async () => {
  const state = fixture({ providerLoans: [], linkedLoanId: loanId });
  assert.deepEqual(await actions.refreshPluggyLoans(), { ok: true });
  assert.equal(state.snapshot().items[0].status, "partial");
  const partial = await actions.loadPluggyLoans();
  assert.equal(partial.data.links[0].status, "stale");
  assert.equal(partial.data.links[0].loan.outstandingCents, 2000);
  assert.equal(partial.data.items[0].loans[0].canLink, false);

  fixture({ reconnect: true, linkedLoanId: loanId });
  assert.deepEqual(await actions.refreshPluggyLoans(), { ok: false, error: "reconnect" });
  const expired = await actions.loadPluggyLoans();
  assert.equal(expired.data.items[0].status, "failed");
  assert.equal(expired.data.items[0].loans[0].outstandingCents, 2000);
  assert.equal(expired.data.items[0].loans[0].canLink, false);
  assert.equal(expired.data.links[0].status, "stale");
});

test("a partial refresh cannot replace known loan fields with missing values", async () => {
  const state = fixture({ linkedLoanId: loanId, providerLoans: [{ ...loan, outstandingCents: null }] });
  const former = state.linked();
  assert.deepEqual(await actions.refreshPluggyLoans(), { ok: true });
  const loaded = await actions.loadPluggyLoans();
  assert.equal(loaded.data.items[0].loans[0].outstandingCents, 2000);
  assert.equal(loaded.data.items[0].loans[0].canLink, false);
  assert.equal(loaded.data.links[0].status, "stale");
  assert.equal(state.linked(), former);
});

test("shows a disconnected link's historical value without treating it as current", async () => {
  fixture({ oldClient: true, linkedLoanId: loanId });
  const loaded = await actions.loadPluggyLoans();
  assert.equal(loaded.data.links[0].status, "disconnected");
  assert.equal(loaded.data.links[0].loan.outstandingCents, 2000);
});

test("rejects an outdated dialog when a different loan was already linked", async () => {
  fixture({ linkedLoanId: loanId });
  const { version } = (await actions.loadPluggyLoans()).data.links[0];
  const existingId = `${itemId}:00000000-0000-0000-0000-000000000022`;
  const state = fixture({ linkedLoanId: existingId });
  assert.deepEqual(await actions.updatePluggyLoanLink({ loanId, debtId }), { ok: false, error: "changed" });
  assert.deepEqual(await actions.updatePluggyLoanLink({ loanId: null, debtId, version }), {
    ok: false,
    error: "changed",
  });
  assert.equal(state.linked().loanId, existingId);
  assert.deepEqual(state.writes, []);
});

test("offers linking only for recent provider observations and refreshes stale links", async () => {
  const state = fixture({ age: 25 * 60 * 60_000, linkedLoanId: loanId });
  const loaded = await actions.loadPluggyLoans();
  assert.equal(loaded.data.items[0].loans[0].canLink, false);
  assert.equal(loaded.data.links[0].status, "stale");
  assert.deepEqual(await actions.updatePluggyLoanLink({ loanId, debtId }), { ok: false, error: "unavailable" });
  assert.deepEqual(await actions.refreshPluggyLoans(), { ok: true });
  const refreshed = await actions.loadPluggyLoans();
  assert.equal(refreshed.data.items[0].loans[0].canLink, true);
  assert.equal(refreshed.data.links[0].status, "current");
  assert.equal(state.linked().lastObservedAt.toISOString(), refreshed.data.links[0].lastObservedAt);
});

test("discards a response after settings credentials or items have changed", async () => {
  const state = fixture({ linkedLoanId: loanId, publishedAfterRotation: true });
  const former = state.snapshot();
  const link = state.linked();
  assert.deepEqual(await actions.refreshPluggyLoans(), { ok: false, error: "changed" });
  assert.equal(state.snapshot(), former);
  assert.equal(state.linked(), link);
});

test("does not revalidate cached balances while the institution is stale or updating", async () => {
  for (const itemStatus of ["OUTDATED", "UPDATING"]) {
    const state = fixture({ linkedLoanId: loanId, itemStatus });
    const previous = state.linked();
    assert.deepEqual(await actions.refreshPluggyLoans(), { ok: false, error: "refresh" });
    assert.equal(state.fetches(), 0);
    assert.equal(state.linked(), previous);
    const loaded = await actions.loadPluggyLoans();
    assert.equal(loaded.data.items[0].loans[0].canLink, false);
    assert.equal(loaded.data.links[0].status, "stale");
  }
});
