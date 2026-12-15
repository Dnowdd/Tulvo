import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  stdin: {
    contents: `
      export * from "./lib/pluggy/sync-undo";
      export * from "./lib/pluggy/undo-card";
      export { cardSourceVersion } from "./lib/pluggy/sync-card";
    `,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
  },
  bundle: true,
  platform: "node",
  external: ["server-only"],
  write: false,
  format: "esm",
});
const { applyCardUndo, cardSourceVersion, inspectCardUndo, readUndoEntries, readUndoKeys, undoPreview } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text.replaceAll('import "server-only";', "")).toString("base64")}`
);

function historyRow(status, id, extras = {}) {
  return {
    kind: "card",
    status,
    id,
    externalId: `pluggy:${id}`,
    amountCents: 2500,
    date: "2026-12-14",
    description: "Coffee shop",
    ...extras,
  };
}

function stored(entries, count = entries.length) {
  return { entries, count };
}

test("undo requires a complete, consistent history with unique local and source identities", () => {
  const valid = [historyRow("created", "new"), historyRow("matched", "old")];
  assert.equal(readUndoEntries(stored(valid), "card", 1).entries.length, 2);
  assert.equal(readUndoEntries(stored(valid, 10), "card", 1).reason, "truncated");
  assert.equal(readUndoEntries(stored(valid), "card", 2).reason, "unavailable");
  assert.equal(readUndoEntries(stored(valid), "bank", 1).reason, "unavailable");
  assert.equal(readUndoEntries(stored([valid[0], { ...valid[1], id: "new" }]), "card", 1).reason, "unavailable");
  assert.equal(
    readUndoEntries(stored([valid[0], { ...valid[1], externalId: "pluggy:new" }]), "card", 1).reason,
    "unavailable",
  );
  assert.equal(readUndoEntries(stored([{ ...valid[0], externalId: undefined }]), "card", 1).reason, "unavailable");
  assert.equal(readUndoEntries(stored([historyRow("known", "new")]), "card", 0).reason, "nothing_to_undo");
});

test("versions depend on eligibility and already-undone selections without exposing source identifiers", () => {
  const { entries } = readUndoEntries(stored([historyRow("created", "new"), historyRow("matched", "old")]), "card", 1);
  const seen = new Map(entries.map(({ key }) => [key, { reason: null, state: "original" }]));
  const initial = undoPreview("run", entries, new Set(), seen, null);
  assert.deepEqual(
    initial.rows.map(({ eligible, effectCents }) => [eligible, effectCents]),
    [
      [true, -2500],
      [true, 0],
    ],
  );
  assert.ok(!JSON.stringify(initial).includes("pluggy:new"));
  const done = readUndoKeys({ keys: [entries[0].key] }, new Date(), entries);
  assert.deepEqual([...done], [entries[0].key]);
  const partial = undoPreview("run", entries, done, seen, null);
  assert.notEqual(partial.version, initial.version);
  assert.equal(partial.rows[0].reason, "already_undone");
  assert.equal(partial.rows[0].eligible, false);
  seen.set(entries[1].key, { reason: "identity_changed", state: "updated" });
  assert.notEqual(undoPreview("run", entries, done, seen, null).version, partial.version);
  assert.equal(readUndoKeys({ keys: [entries[0].key, entries[0].key] }, new Date(), entries), null);
  assert.equal(readUndoKeys(null, new Date(), entries), null);
});

const startedAt = new Date("2026-12-14T10:00:00Z");
const finishedAt = new Date("2026-12-14T10:00:05Z");
const after = new Date("2026-12-14T10:00:06Z");

function expense(entry, extras = {}) {
  return {
    id: entry.id,
    date: new Date(entry.date),
    description: entry.description,
    amount: { times: () => ({ toNumber: () => entry.amountCents }) },
    createdAt: startedAt,
    updatedAt: finishedAt,
    paidAt: null,
    subscriptionCharge: null,
    _count: { adjustments: 0 },
    pluggyTransaction: {
      externalId: entry.externalId,
      sourcePluggyId: entry.id,
      sourceVersion: cardSourceVersion(entry),
    },
    ...extras,
  };
}

test("card undo protects paid, edited and dependent expenses and keeps local matches", async () => {
  const rows = [
    historyRow("created", "eligible"),
    historyRow("created", "paid"),
    historyRow("created", "dependent"),
    historyRow("created", "edited"),
    historyRow("created", "changed-id"),
    historyRow("matched", "paid-match"),
    historyRow("created", "refunded"),
  ];
  const { entries } = readUndoEntries(stored(rows), "card", 6);
  const tx = {
    creditCard: {
      async findFirst(args) {
        assert.deepEqual(args.where, { id: "card", userId: "owner", archivedAt: null });
        return {
          expenses: [
            expense(entries[0]),
            expense(entries[1], { paidAt: after }),
            expense(entries[2], { subscriptionCharge: { id: "charge" } }),
            expense(entries[3], { updatedAt: after }),
            expense(entries[4], { pluggyTransaction: null }),
            expense(entries[5], { paidAt: after, updatedAt: after }),
            expense(entries[6], { _count: { adjustments: 1 } }),
          ],
        };
      },
    },
  };
  const inspected = await inspectCardUndo(tx, "owner", "card", entries, { startedAt, finishedAt });
  assert.deepEqual(
    [...inspected.values()].map(({ reason }) => reason),
    [null, "paid", "dependent", "changed", "identity_changed", null, "dependent"],
  );

  const operations = [];
  await applyCardUndo(
    {
      pluggyCardTransaction: {
        async updateMany({ where, data }) {
          assert.equal(where.creditCard.is.userId, "owner");
          assert.equal(data.cardExpenseId, null);
          operations.push(...where.OR.map(({ cardExpenseId }) => `detach:${cardExpenseId}`));
          return { count: where.OR.length };
        },
      },
      cardExpense: {
        async deleteMany({ where }) {
          assert.equal(where.paidAt, null);
          assert.deepEqual(where.subscriptionCharge, { is: null });
          assert.deepEqual(where.adjustments, { none: {} });
          operations.push(...where.id.in.map((id) => `remove:${id}`));
          return { count: where.id.in.length };
        },
      },
    },
    "owner",
    "card",
    [entries[0], entries[5]],
  );
  assert.deepEqual(operations, ["detach:eligible", "detach:paid-match", "remove:eligible"]);
});
