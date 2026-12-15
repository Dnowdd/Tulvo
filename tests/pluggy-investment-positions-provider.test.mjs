import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "server-only": "",
  "next/cache": "export const revalidatePath = () => undefined;",
  "next-intl/server": "export const getTranslations = async () => key => key;",
  "@/lib/prisma": "export const prisma = new Proxy({}, { get: (_, key) => globalThis.positionsDb[key] });",
  "@/lib/ai/crypto": "export const decryptSecret = () => 'fake';",
  "@/lib/pluggy/connection": "export const pluggyAllowedUser = async () => ({ id: 'owner' });",
  "@/lib/pluggy/client": `
    export class PluggyError extends Error {}
    export const pluggyApiKey = async () => 'api-key';
    export const pluggyGet = (...args) => globalThis.positionsDb.request(...args);
  `,
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { refreshPluggyInvestmentPositions } from "./lib/actions/pluggy-investment-positions";
      export { normalizePluggyInvestmentPositions, readPluggyInvestmentPositions } from "./lib/pluggy/investment-positions";
    `,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "position-test-stubs",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path }) =>
          Object.hasOwn(stubs, path) ? { path, namespace: "position-test" } : null,
        );
        builder.onLoad({ filter: /.*/, namespace: "position-test" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});

const { normalizePluggyInvestmentPositions, readPluggyInvestmentPositions, refreshPluggyInvestmentPositions } =
  await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);
const itemId = "11111111-1111-4111-8111-111111111111";
const otherItemId = "22222222-2222-4222-8222-222222222222";
const known = {
  id: "position",
  itemId,
  name: "Tesouro",
  type: "FIXED_INCOME",
  date: "2026-01-08",
  balance: 53.68,
  currencyCode: "BRL",
};

test("accepts dated BRL net value, reported zero, and avoids conflicts and foreign sources", () => {
  const observed = new Date("2026-01-11T11:00:00.000Z");
  const item = normalizePluggyInvestmentPositions(
    [
      { ...known, amount: 9999 },
      { ...known, id: "zero", status: "TOTAL_WITHDRAWAL", balance: 0 },
      { ...known, id: "gross-only", balance: null, amount: 110 },
      { ...known, id: "different-item", itemId: otherItemId },
      { ...known, id: "foreign", currencyCode: "USD" },
      { ...known, id: "invalid-date", date: "2026-02-31" },
      { ...known, id: "undated", date: null },
      { ...known, id: "conflict", balance: 10 },
      { ...known, id: "conflict", balance: 11 },
    ],
    itemId,
    observed,
  );
  assert.equal(item.status, "partial");
  assert.deepEqual(
    item.positions.map(({ id, balanceCents, valueDay }) => [id, balanceCents, valueDay]),
    [
      [`${itemId}:position`, 5368, known.date],
      [`${itemId}:zero`, 0, known.date],
    ],
  );
  const snapshot = { clientId: "source", checkedAt: observed.toISOString(), items: [item] };
  assert.deepEqual(readPluggyInvestmentPositions(snapshot, "source", [itemId], observed).items, [item]);
  assert.deepEqual(readPluggyInvestmentPositions(snapshot, "different", [itemId], observed).items, []);
  assert.deepEqual(readPluggyInvestmentPositions(snapshot, "source", [otherItemId], observed).items, []);
});

function fixture({ replaced = false } = {}) {
  const requests = [];
  const saved = [];
  const latest = [];
  const values = [];
  const oldDay = new Date("2026-01-09T12:00:00.000Z");
  const previous = normalizePluggyInvestmentPositions(
    [{ ...known, itemId: otherItemId, id: "old", balance: 2 }],
    otherItemId,
    oldDay,
  );
  let checkedAt;
  const db = {
    pluggySettings: {
      findUnique() {
        return { clientId: "source", clientSecretEncrypted: "secret", itemIds: [itemId, otherItemId] };
      },
      updateManyAndReturn({ where, data }) {
        assert.deepEqual(where.itemIds, { equals: [itemId, otherItemId] });
        assert.equal(where.userId, "owner");
        checkedAt = data.investmentPositionsCheckedAt;
        return [
          { investmentPositionsSnapshot: { checkedAt: oldDay.toISOString(), clientId: "source", items: [previous] } },
        ];
      },
      updateMany({ where, data }) {
        assert.equal(where.investmentPositionsCheckedAt, checkedAt);
        assert.equal(where.clientSecretEncrypted, "secret");
        saved.push(data.investmentPositionsSnapshot);
        return { count: replaced ? 0 : 1 };
      },
    },
    pluggyInvestmentLink: {
      findMany({ where }) {
        assert.deepEqual(where.holding.is, { userId: "owner", archivedAt: null });
        return [{ holdingId: "holding", itemId, investmentId: `${itemId}:position` }];
      },
      updateMany(input) {
        latest.push(input);
      },
    },
    pluggyInvestmentValuation: {
      upsert(input) {
        values.push(input);
      },
    },
    request(path) {
      requests.push(path);
      const id = new URL(path, "https://example.test").searchParams.get("itemId");
      if (id === otherItemId) throw new Error("provider unavailable");
      return { next: null, results: [known] };
    },
    $transaction: (callback) => callback(db),
  };
  globalThis.positionsDb = db;
  return { requests, saved, latest, values };
}

test("preserves failed items and refreshes only current active links and dated history", async () => {
  const result = fixture();
  const action = await refreshPluggyInvestmentPositions();
  assert.equal(action.ok, true);
  assert.equal(action.data.failed, 1);
  assert.equal(result.saved[0].items[1].status, "failed");
  assert.equal(result.saved[0].items[1].positions[0].balanceCents, 200);
  assert.equal(result.latest[0].data.bankValue, "53.68");
  assert.equal(result.latest[0].where.OR[1].bankDay.lt.toISOString().slice(0, 10), known.date);
  assert.equal(result.values[0].create.value, "53.68");

  const changed = fixture({ replaced: true });
  assert.deepEqual(await refreshPluggyInvestmentPositions(), { ok: false, error: "setup" });
  assert.equal(changed.latest.length, 0);
  assert.equal(changed.values.length, 0);
});
