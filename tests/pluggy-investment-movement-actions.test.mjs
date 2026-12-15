import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "next/cache": "export const revalidatePath = () => {};",
  "next-intl/server": "export const getTranslations = async () => key => key;",
  "@/lib/ai/crypto": "export const decryptSecret = () => { throw new Error('unexpected'); };",
  "@/lib/pluggy/client":
    "export class PluggyError extends Error {}; export const pluggyApiKey = () => {}, pluggyItem = () => {};",
  "@/lib/pluggy/connection": "export const pluggyAllowedUser = async () => ({ id: 'owner' });",
  "@/lib/pluggy/investment-movements":
    "export const fetchPluggyInvestmentMovements = () => { throw new Error('unexpected'); };",
  "@/lib/prisma":
    "export const prisma = new Proxy({ $transaction: (work, options) => globalThis.investmentFixture.run(work, options) }, {get: (target, key) => key in target ? target[key] : globalThis.investmentFixture.db[key]});",
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { linkPluggyInvestmentMovement, unlinkPluggyInvestmentMovement, unlinkSavedPluggyInvestmentMovement, loadPluggyInvestmentMovements } from "./lib/actions/pluggy-investment-movements";
      export { investmentMovementsCache, investmentMovementVersion, savedInvestmentMatchId } from "./lib/pluggy/investment-movement-match";
    `,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
  },
  bundle: true,
  platform: "node",
  write: false,
  format: "esm",
  plugins: [
    {
      name: "movement-action-stubs",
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
const scope = { clientId: "client", itemId: "item", investmentId: "item:source" };
const movement = {
  id: "movement",
  day: "2026-12-12",
  kind: "contribution",
  grossCents: 500,
  cashCents: 500,
  cashSource: "net",
  description: null,
};
const input = {
  holdingId: "holding",
  movementId: movement.id,
  transactionId: "ledger",
  version: actions.investmentMovementVersion(scope, movement),
};
function fixture(initialMatch = null, { settlesDebt = false, linked = true } = {}) {
  let matched = initialMatch;
  let creates = 0;
  const transaction = {
    id: "ledger",
    accountId: "cash",
    description: "Aporte",
    date: new Date("2026-12-12T00:00:00Z"),
    amount: { times: () => ({ toNumber: () => -500 }) },
    account: { name: "Cash" },
  };
  const db = {
    holding: {
      findFirst: ({ where }) => {
        assert.deepEqual(where, { id: "holding", userId: "owner", archivedAt: null });
        return { id: "holding" };
      },
    },
    bankAccount: { findMany: () => [] },
    debt: {
      findFirst: ({ where }) => {
        assert.deepEqual(where, { userId: "owner", settleTransactionId: "ledger" });
        return settlesDebt ? { id: "settled-debt" } : null;
      },
    },
    pluggyInvestmentLink: {
      findFirst: ({ where }) => {
        assert.deepEqual(where, {
          userId: "owner",
          holdingId: "holding",
          holding: { userId: "owner", archivedAt: null },
        });
        return linked
          ? {
              ...scope,
              holdingId: "holding",
              userId: "owner",
              settings: { clientId: scope.clientId, itemIds: [scope.itemId] },
              movementsSnapshot: actions.investmentMovementsCache(scope, {
                checkedAt: "2026-12-14T16:00:00Z",
                partial: false,
                movements: [movement],
              }),
            }
          : null;
      },
    },
    transaction: {
      findFirst: ({ where }) => {
        assert.equal(where.userId, "owner");
        assert.deepEqual(where.cofrinhoMovement, { is: null });
        assert.deepEqual(where.subscriptionCharge, { is: null });
        assert.equal(where.transferGroupId, null);
        assert.deepEqual(where.account, {
          userId: "owner",
          archivedAt: null,
          pluggyLink: { userId: "owner", itemId: scope.itemId },
        });
        return transaction;
      },
    },
    pluggyInvestmentMovementMatch: {
      findMany: ({ where }) => {
        assert.deepEqual(where.transaction, { userId: "owner", account: { userId: "owner" } });
        return matched
          ? [
              {
                ...scope,
                holdingId: "holding",
                movementId: "movement",
                transactionId: matched,
                transaction,
                holding: { name: "Old holding" },
              },
            ]
          : [];
      },
      findFirst: ({ where }) => {
        assert.deepEqual(where, {
          userId: "owner",
          transaction: { userId: "owner", account: { userId: "owner" } },
          OR: [{ holdingId: "holding" }],
          transactionId: "ledger",
        });
        return matched ? { ...scope, holdingId: "holding", movementId: "movement", transactionId: matched } : null;
      },
      findUnique: ({ where }) => {
        assert.deepEqual(where.userId_clientId_itemId_investmentId_movementId, {
          ...scope,
          userId: "owner",
          movementId: "movement",
        });
        return matched ? { transactionId: matched } : null;
      },
      create: ({ data }) => {
        assert.deepEqual(data, {
          ...scope,
          userId: "owner",
          movementId: "movement",
          holdingId: "holding",
          transactionId: "ledger",
        });
        matched = data.transactionId;
        creates++;
      },
      deleteMany: ({ where }) => {
        assert.deepEqual(where, {
          ...scope,
          userId: "owner",
          movementId: "movement",
          transactionId: "ledger",
          ...(!linked ? { holdingId: "holding" } : {}),
        });
        if (matched === where.transactionId) {
          matched = null;
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
  };
  globalThis.investmentFixture = {
    db,
    run: (work, options) => {
      assert.equal(options.isolationLevel, "Serializable");
      return work(db);
    },
  };
  return { matched: () => matched, creates: () => creates };
}

test("validates current provider version and only links one verified local transaction", async () => {
  const state = fixture();
  assert.deepEqual(await actions.linkPluggyInvestmentMovement({ ...input, version: "x".repeat(43) }), {
    ok: false,
    error: "changed",
  });
  assert.equal(state.creates(), 0);
  assert.deepEqual(await actions.linkPluggyInvestmentMovement(input), { ok: true });
  assert.deepEqual(await actions.linkPluggyInvestmentMovement(input), { ok: true });
  assert.equal(state.creates(), 1);
});
test("unlinking an already cleared link is idempotent, while a rematch is preserved", async () => {
  const state = fixture("another-ledger");
  assert.deepEqual(await actions.unlinkPluggyInvestmentMovement(input), { ok: false, error: "changed" });
  assert.equal(state.matched(), "another-ledger");
  fixture("ledger");
  assert.deepEqual(await actions.unlinkPluggyInvestmentMovement(input), { ok: true });
  assert.deepEqual(await actions.unlinkPluggyInvestmentMovement(input), { ok: true });
});

test("debt settlement is unavailable for investment reconciliation", async () => {
  const state = fixture(null, { settlesDebt: true });
  assert.deepEqual(await actions.linkPluggyInvestmentMovement(input), { ok: false, error: "changed" });
  assert.equal(state.creates(), 0);
});

test("a saved match remains visible and reversible after unlinking the provider", async () => {
  const state = fixture("ledger", { linked: false });
  const loaded = await actions.loadPluggyInvestmentMovements({ holdingId: "holding" });
  assert.equal(loaded.ok, true);
  assert.equal(loaded.data.canRefresh, false);
  assert.equal(loaded.data.movements.length, 0);
  const [entry] = loaded.data.savedMatches;
  assert.equal(entry.holdingName, "Old holding");
  assert.equal(entry.transactionId, "ledger");
  const saved = { holdingId: "holding", transactionId: "ledger", id: entry.id };
  assert.deepEqual(await actions.unlinkSavedPluggyInvestmentMovement({ ...saved, id: "x".repeat(43) }), {
    ok: false,
    error: "changed",
  });
  assert.deepEqual(await actions.unlinkSavedPluggyInvestmentMovement(saved), { ok: true });
  assert.equal(state.matched(), null);
});
