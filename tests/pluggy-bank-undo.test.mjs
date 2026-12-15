import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: ["lib/pluggy/undo-bank.ts"],
  absWorkingDir: fileURLToPath(new URL("..", import.meta.url)),
  platform: "node",
  bundle: true,
  write: false,
  format: "esm",
  external: ["server-only"],
});
const { inspectBankUndo, applyBankUndo } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text.replace('import "server-only";', "")).toString("base64")}`
);

const userId = "owner";
const accountId = "my-checking";
const run = { startedAt: new Date("2026-12-14T10:00:00Z"), finishedAt: new Date("2026-12-14T10:00:01Z") };
const created = {
  key: "created-row",
  id: "created-tx",
  externalId: "pluggy-created",
  kind: "bank",
  status: "created",
  amountCents: -12_051,
  description: "Mercado do bairro",
  date: "2026-12-12",
};
const matched = {
  ...created,
  key: "matched-row",
  id: "matched-tx",
  externalId: "pluggy-matched",
  status: "matched",
};

function decimal(cents) {
  return { times: () => ({ toFixed: () => String(cents) }), toString: () => String(cents) };
}

function ledgerItem(entry, data = {}) {
  return {
    id: entry.id,
    userId,
    accountId,
    amount: decimal(entry.amountCents),
    date: new Date(entry.date),
    description: entry.description,
    notes: null,
    kind: "SAIDA",
    transferGroupId: null,
    categoryId: null,
    merchantId: null,
    createdAt: new Date("2026-12-14T10:00:00.300Z"),
    updatedAt: new Date("2026-12-14T10:00:00.400Z"),
    cofrinhoMovement: null,
    subscriptionCharge: null,
    statementImportIdentities: [
      {
        accountId,
        fingerprint: createHash("sha256")
          .update(JSON.stringify(["bank-id-v1", entry.externalId]))
          .digest("hex"),
        externalId: entry.externalId,
        origin: "pluggy",
        sourceBalanceCents: null,
      },
    ],
    ...data,
  };
}

function fixture({ ledger = [], balance = 20_000n, debtIds = [], ignoredIds = [], active = true } = {}) {
  const writes = [];
  const tx = {
    bankAccount: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: accountId, userId, archivedAt: null });
        return active ? { balance: decimal(balance) } : null;
      },
      update: async (arg) => writes.push(["balance", arg]),
    },
    transaction: {
      findMany: async ({ where }) =>
        ledger.filter(
          (row) => row.userId === where.userId && row.accountId === where.accountId && where.id.in.includes(row.id),
        ),
      deleteMany: async ({ where }) => {
        writes.push(["deleteTrans", where]);
        return { count: where.id.in.length };
      },
    },
    debt: { findMany: async () => debtIds.map((settleTransactionId) => ({ settleTransactionId })) },
    pluggyBankIgnored: {
      findMany: async () => ignoredIds.map((externalId) => ({ externalId })),
      createMany: async ({ data }) => writes.push(["ignore", data]),
    },
    statementImportIdentity: {
      deleteMany: async ({ where }) => {
        writes.push(["detach", where.OR]);
        return { count: where.OR.length };
      },
    },
  };
  return { tx, writes };
}

test("bank undo reverses only the created entry, detaches exact identities and prevents reimport", async () => {
  const original = ledgerItem(matched, {
    description: "Edited local description",
    amount: decimal(-12_000),
    updatedAt: new Date("2026-12-15"),
  });
  original.statementImportIdentities.push({ accountId, externalId: "csv-external", origin: "csv" });
  const { tx, writes } = fixture({ ledger: [ledgerItem(created), original] });
  const inspection = await inspectBankUndo(tx, userId, accountId, [created, matched], run);
  assert.deepEqual(
    [...inspection.values()].map(({ reason }) => reason),
    [null, null],
  );

  await applyBankUndo(tx, userId, accountId, [created, matched]);
  assert.deepEqual(writes, [
    ["balance", { where: { id: accountId, userId, archivedAt: null }, data: { balance: "320.51" } }],
    [
      "detach",
      [created, matched].map((entry) => ({
        accountId,
        transactionId: entry.id,
        fingerprint: ledgerItem(entry).statementImportIdentities[0].fingerprint,
        externalId: entry.externalId,
        origin: "pluggy",
      })),
    ],
    ["deleteTrans", { userId, accountId, id: { in: [created.id] }, investmentMovementMatch: null }],
    ["ignore", [created, matched].map(({ externalId }) => ({ bankAccountId: accountId, externalId }))],
  ]);
});

test("bank undo refuses modified or dependent created entries and changed source bindings", async () => {
  const own = ledgerItem(created);
  for (const [data, options, reason] of [
    [{ userId: "someone-else" }, {}, "missing"],
    [{ accountId: "other-account" }, {}, "missing"],
    [{}, { active: false }, "missing"],
    [{}, { ignoredIds: [created.externalId] }, "already_undone"],
    [{ notes: "manual note" }, {}, "changed"],
    [{ date: new Date("2026-12-13") }, {}, "changed"],
    [{ amount: decimal(-12_050) }, {}, "changed"],
    [{ updatedAt: new Date("2026-12-15") }, {}, "changed"],
    [{ transferGroupId: "transfer" }, {}, "dependent"],
    [{ cofrinhoMovement: { id: "movement" } }, {}, "dependent"],
    [{ subscriptionCharge: { id: "charge" } }, {}, "dependent"],
    [{ investmentMovementMatch: { transactionId: "transaction" } }, {}, "dependent"],
    [{}, { debtIds: [created.id] }, "dependent"],
    [{ statementImportIdentities: [{ ...own.statementImportIdentities[0], origin: "csv" }] }, {}, "identity_changed"],
    [
      { statementImportIdentities: [{ ...own.statementImportIdentities[0], fingerprint: "different" }] },
      {},
      "identity_changed",
    ],
    [{ statementImportIdentities: [...own.statementImportIdentities, { origin: "csv" }] }, {}, "identity_changed"],
  ]) {
    const { tx } = fixture({ ledger: [ledgerItem(created, data)], ...options });
    const inspection = await inspectBankUndo(tx, userId, accountId, [created], run);
    assert.equal(inspection.get(created.key).reason, reason);
  }
});

test("bank undo matches existing entries without changing balance and rejects overflow before writing", async () => {
  const detach = fixture({ ledger: [ledgerItem(matched)] });
  await applyBankUndo(detach.tx, userId, accountId, [matched]);
  assert.deepEqual(
    detach.writes.map(([operation]) => operation),
    ["detach", "ignore"],
  );

  const overflow = fixture({ ledger: [ledgerItem(created)], balance: 99_999_999_999_998n });
  await assert.rejects(applyBankUndo(overflow.tx, userId, accountId, [created]), /balance overflow/);
  assert.deepEqual(overflow.writes, []);
});
