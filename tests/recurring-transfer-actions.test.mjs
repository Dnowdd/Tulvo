import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWithStubs } from "./fixtures/fake-prisma.mjs";

const { createRecurring, confirmBill } = await loadWithStubs("../../lib/actions/recurring.ts", {
  "next/cache": "export const revalidatePath = () => {};",
  "next-intl/server": "export const getTranslations = async () => key => key;",
  "@/lib/session": "export const requireUser = async () => ({ id: 'owner' });",
  "@/lib/merchants/data": "export const resolveMerchantId = async () => 'merchant-guess';",
});

const decimal = (value) => ({ toNumber: () => value });

function fixture({ archived = [] } = {}) {
  const state = { entries: [], transactions: [], occurrences: [], increments: [] };
  const accounts = ["checking", "savings", "old"].map((id) => ({
    id,
    userId: "owner",
    archivedAt: archived.includes(id) ? new Date() : null,
  }));
  const db = {
    bankAccount: {
      findFirst: async ({ where }) =>
        accounts.find(
          (account) =>
            account.id === where.id &&
            account.userId === where.userId &&
            (where.archivedAt !== null || account.archivedAt === null),
        ) ?? null,
      update: async ({ where, data }) => state.increments.push([where.id, data.balance.increment]),
    },
    category: { findFirst: async () => ({ id: "cat" }) },
    recurringEntry: {
      create: async ({ data }) => {
        state.entries.push({ id: `entry${state.entries.length + 1}`, ...data });
      },
      findFirst: async ({ where }) => state.entries.find((entry) => entry.id === where.id) ?? null,
    },
    transaction: {
      create: async ({ data }) => {
        const row = { ...data, id: `tx${state.transactions.length + 1}` };
        state.transactions.push(row);
        return { id: row.id };
      },
    },
    recurringOccurrence: {
      create: async ({ data }) => {
        if (
          state.occurrences.some(
            (row) => row.entryId === data.entryId && row.dueDate.getTime() === data.dueDate.getTime(),
          )
        )
          throw { code: "P2002" };
        state.occurrences.push(data);
      },
    },
    $transaction: async (work) => {
      const snapshot = structuredClone({
        transactions: state.transactions,
        occurrences: state.occurrences,
        increments: state.increments,
      });
      try {
        return await work(db);
      } catch (error) {
        state.transactions = snapshot.transactions;
        state.occurrences = snapshot.occurrences.map((row) => ({ ...row, dueDate: new Date(row.dueDate) }));
        state.increments = snapshot.increments;
        throw error;
      }
    },
  };
  globalThis.fakeDb = { db };
  return state;
}

const base = {
  description: "Savings",
  amount: 250,
  kind: "MOVIMENTACAO",
  accountId: "checking",
  toAccountId: "savings",
  categoryId: "cat",
  merchantId: "merchant",
  frequency: "MONTH",
  anchorDay: 5,
  startDate: "2026-12-05",
  end: "never",
  endDate: "",
  maxOccurrences: 12,
  mode: "CONFIRM",
};

test("saves a recurring transfer with its destination and without category or merchant", async () => {
  const state = fixture();
  await createRecurring(base);
  assert.equal(state.entries.length, 1);
  assert.equal(state.entries[0].kind, "MOVIMENTACAO");
  assert.equal(state.entries[0].toAccountId, "savings");
  assert.equal(state.entries[0].categoryId, null);
  assert.equal(state.entries[0].merchantId, null);
});

test("rejects transfers to the same, missing, or archived destination", async () => {
  const state = fixture({ archived: ["old"] });
  for (const toAccountId of ["checking", null, "old", "stranger"]) {
    await assert.rejects(createRecurring({ ...base, toAccountId }), (error) =>
      ["transferTarget", "accountNotFound"].includes(error.message),
    );
  }
  assert.equal(state.entries.length, 0);
});

test("income and expense entries never keep a destination account", async () => {
  const state = fixture();
  await createRecurring({ ...base, kind: "SAIDA" });
  assert.equal(state.entries[0].toAccountId, null);
  assert.equal(state.entries[0].categoryId, "cat");
  assert.equal(state.entries[0].merchantId, "merchant-guess");
});

test("confirming a recurring transfer posts both legs once and refuses an archived destination", async () => {
  const state = fixture();
  await createRecurring(base);
  const [entry] = state.entries;
  entry.userId = "owner";
  entry.endedAt = null;
  entry.resumeOn = null;
  entry.endDate = null;
  entry.maxOccurrences = null;
  entry.startDate = new Date("2026-12-05T00:00:00.000Z");
  entry.amount = decimal(250);
  await confirmBill(entry.id, "2026-12-05", { amount: 240, date: "2026-12-06" });
  assert.equal(state.transactions.length, 2);
  assert.deepEqual(
    state.transactions.map(({ accountId, amount, kind }) => [accountId, amount, kind]),
    [
      ["checking", -240, "MOVIMENTACAO"],
      ["savings", 240, "MOVIMENTACAO"],
    ],
  );
  await assert.rejects(confirmBill(entry.id, "2026-12-05", { amount: 240, date: "2026-12-06" }), {
    message: "alreadyResolved",
  });
  assert.equal(state.transactions.length, 2);
  assert.equal(state.occurrences.length, 1);
});

test("confirming is refused when the destination account was archived", async () => {
  const state = fixture({ archived: ["savings"] });
  state.entries.push({
    id: "late",
    userId: "owner",
    description: "Savings",
    amount: decimal(250),
    kind: "MOVIMENTACAO",
    accountId: "checking",
    toAccountId: "savings",
    categoryId: null,
    merchantId: null,
    frequency: "MONTH",
    anchorDay: 5,
    startDate: new Date("2026-12-05T00:00:00.000Z"),
    endDate: null,
    maxOccurrences: null,
    resumeOn: null,
    endedAt: null,
  });
  await assert.rejects(confirmBill("late", "2026-12-05", { amount: 250, date: "2026-12-05" }), {
    message: "accountNotFound",
  });
  assert.equal(state.transactions.length, 0);
});
