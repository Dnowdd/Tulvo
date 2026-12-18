import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/recurring-post.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
});
const { postDueOccurrences, postOccurrence } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const decimal = (value) => ({ toNumber: () => value });
const day = (iso) => new Date(`${iso}T00:00:00.000Z`);
const iso = (date) => date.toISOString().slice(0, 10);
const tick = () => new Promise((resolve) => setImmediate(resolve));

function fakeDb(entries) {
  const committed = { occurrences: [], transactions: [], balances: { checking: 1000, savings: 0 } };
  const locks = new Map();
  let ids = 0;

  async function $transaction(callback) {
    const draft = { occurrences: [], transactions: [], deltas: {}, keys: [] };
    let release;
    const finished = new Promise((resolve) => (release = resolve));
    const tx = {
      transaction: {
        async create({ data }) {
          await tick();
          const row = { ...data, id: `tx${++ids}` };
          draft.transactions.push(row);
          return { id: row.id };
        },
      },
      recurringOccurrence: {
        async create({ data }) {
          await tick();
          const key = `${data.entryId}:${iso(data.dueDate)}`;
          while (locks.has(key)) {
            const outcome = await locks.get(key);
            if (outcome) throw { code: "P2002" };
          }
          if (committed.occurrences.some((row) => `${row.entryId}:${iso(row.dueDate)}` === key)) {
            throw { code: "P2002" };
          }
          locks.set(key, finished);
          draft.keys.push(key);
          draft.occurrences.push(data);
          return data;
        },
      },
      bankAccount: {
        async update({ where, data }) {
          await tick();
          draft.deltas[where.id] = (draft.deltas[where.id] ?? 0) + data.balance.increment;
        },
      },
    };
    try {
      const result = await callback(tx);
      committed.occurrences.push(...draft.occurrences);
      committed.transactions.push(...draft.transactions);
      for (const [id, delta] of Object.entries(draft.deltas)) committed.balances[id] += delta;
      for (const key of draft.keys) locks.delete(key);
      release(true);
      return result;
    } catch (error) {
      for (const key of draft.keys) locks.delete(key);
      release(false);
      throw error;
    }
  }

  return {
    committed,
    $transaction,
    recurringEntry: {
      async findMany({ where }) {
        await tick();
        return entries
          .filter((entry) => entry.mode === where.mode && !entry.endedAt)
          .map((entry) => ({
            ...entry,
            occurrences: committed.occurrences
              .filter((row) => row.entryId === entry.id)
              .map((row) => ({ dueDate: row.dueDate })),
          }));
      },
    },
  };
}

const rent = {
  id: "rent",
  description: "Rent",
  amount: decimal(1500),
  kind: "SAIDA",
  accountId: "checking",
  categoryId: null,
  merchantId: null,
  frequency: "MONTH",
  anchorDay: 31,
  startDate: day("2026-09-01"),
  endDate: null,
  maxOccurrences: null,
  resumeOn: null,
  mode: "AUTO",
  endedAt: null,
};
const salary = { ...rent, id: "salary", description: "Salary", amount: decimal(5000), kind: "ENTRADA", anchorDay: 5 };
const manual = { ...rent, id: "power", description: "Power", mode: "CONFIRM" };

test("posts every due automatic occurrence once, with the month-end fallback", async () => {
  const db = fakeDb([rent, salary, manual]);
  assert.equal(await postDueOccurrences(db, "user", "2026-12-17"), 7);
  assert.deepEqual(
    db.committed.occurrences.map((row) => `${row.entryId}:${iso(row.dueDate)}`),
    [
      "rent:2026-09-30",
      "rent:2026-10-31",
      "rent:2026-11-30",
      "salary:2026-09-05",
      "salary:2026-10-05",
      "salary:2026-11-05",
      "salary:2026-12-05",
    ],
  );
  assert.equal(db.committed.transactions.length, 7);
  assert.equal(db.committed.balances.checking, 1000 - 3 * 1500 + 4 * 5000);
  assert.deepEqual(
    db.committed.transactions.map((row) => row.amount),
    [-1500, -1500, -1500, 5000, 5000, 5000, 5000],
  );
});

test("running again posts nothing new", async () => {
  const db = fakeDb([rent]);
  assert.equal(await postDueOccurrences(db, "user", "2026-12-17"), 3);
  assert.equal(await postDueOccurrences(db, "user", "2026-12-17"), 0);
  assert.equal(await postDueOccurrences(db, "user", "2026-12-31"), 1);
  assert.equal(db.committed.transactions.length, 4);
  assert.equal(db.committed.balances.checking, 1000 - 4 * 1500);
});

test("two concurrent requests cannot post the same occurrence twice", async () => {
  const db = fakeDb([rent, salary]);
  const results = await Promise.all([
    postDueOccurrences(db, "user", "2026-12-17"),
    postDueOccurrences(db, "user", "2026-12-17"),
    postDueOccurrences(db, "user", "2026-12-17"),
  ]);
  assert.equal(
    results.reduce((sum, count) => sum + count, 0),
    7,
  );
  const keys = db.committed.occurrences.map((row) => `${row.entryId}:${iso(row.dueDate)}`);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(db.committed.transactions.length, 7);
  assert.equal(db.committed.balances.checking, 1000 - 3 * 1500 + 4 * 5000);
});

test("a confirmed occurrence is never generated again", async () => {
  const db = fakeDb([rent]);
  assert.equal(await postOccurrence(db, "user", rent, "2026-09-30", 1490, "2026-10-01"), true);
  assert.equal(await postOccurrence(db, "user", rent, "2026-09-30", 1490, "2026-10-01"), false);
  assert.equal(await postDueOccurrences(db, "user", "2026-10-31"), 1);
  assert.deepEqual(
    db.committed.transactions.map((row) => [iso(row.date), row.amount]),
    [
      ["2026-10-01", -1490],
      ["2026-10-31", -1500],
    ],
  );
});

test("respects the cap per run", async () => {
  const db = fakeDb([rent, salary]);
  assert.equal(await postDueOccurrences(db, "user", "2026-12-17", 4), 4);
  assert.equal(await postDueOccurrences(db, "user", "2026-12-17", 4), 3);
});

const savingsTransfer = {
  ...rent,
  id: "savings",
  description: "Monthly savings",
  amount: decimal(300),
  kind: "MOVIMENTACAO",
  toAccountId: "savings",
  anchorDay: 5,
};

test("a recurring transfer posts both legs once, linked by a transfer group, with a net-zero balance change", async () => {
  const db = fakeDb([savingsTransfer]);
  assert.equal(await postDueOccurrences(db, "user", "2026-11-10"), 3);
  assert.equal(await postDueOccurrences(db, "user", "2026-11-10"), 0);
  const { transactions, occurrences, balances } = db.committed;
  assert.equal(transactions.length, 6);
  assert.equal(occurrences.length, 3);
  assert.deepEqual(new Set(transactions.map((row) => row.kind)), new Set(["MOVIMENTACAO"]));
  const [out, incoming] = transactions;
  assert.equal(out.accountId, "checking");
  assert.equal(out.amount, -300);
  assert.equal(incoming.accountId, "savings");
  assert.equal(incoming.amount, 300);
  assert.equal(out.transferGroupId, incoming.transferGroupId);
  assert.equal(out.description, "Monthly savings");
  assert.equal(occurrences[0].transactionId, out.id);
  assert.equal(balances.checking, 1000 - 900);
  assert.equal(balances.savings, 900);
});

test("confirming a recurring transfer is idempotent per entry and due date", async () => {
  const db = fakeDb([savingsTransfer]);
  assert.equal(await postOccurrence(db, "user", savingsTransfer, "2026-10-05", 280, "2026-10-06"), true);
  assert.equal(await postOccurrence(db, "user", savingsTransfer, "2026-10-05", 280, "2026-10-06"), false);
  assert.equal(db.committed.transactions.length, 2);
  assert.equal(db.committed.balances.checking, 720);
  assert.equal(db.committed.balances.savings, 280);
  assert.equal(await postDueOccurrences(db, "user", "2026-11-10"), 2);
  assert.equal(db.committed.transactions.length, 6);
});

test("concurrent runs post a recurring transfer once", async () => {
  const db = fakeDb([savingsTransfer]);
  const results = await Promise.all([
    postDueOccurrences(db, "user", "2026-11-10"),
    postDueOccurrences(db, "user", "2026-11-10"),
  ]);
  assert.equal(results[0] + results[1], 3);
  assert.equal(db.committed.transactions.length, 6);
  assert.equal(db.committed.balances.checking + db.committed.balances.savings, 1000);
});

test("a transfer without a distinct destination is never posted", async () => {
  const db = fakeDb([]);
  await assert.rejects(
    postOccurrence(db, "user", { ...savingsTransfer, toAccountId: null }, "2026-10-05", 300, "2026-10-05"),
  );
  await assert.rejects(
    postOccurrence(db, "user", { ...savingsTransfer, toAccountId: "checking" }, "2026-10-05", 300, "2026-10-05"),
  );
  assert.equal(db.committed.transactions.length, 0);
  assert.equal(db.committed.occurrences.length, 0);
});
