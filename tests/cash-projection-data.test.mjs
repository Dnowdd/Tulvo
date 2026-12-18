import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "server-only": "",
  "@/lib/prisma": `export const prisma = new Proxy({}, {get: (_, key) => globalThis.cashProjectionFixture[key]});`,
  "@/lib/pluggy/statement": `export const pluggyToday = () => '2026-12-16';`,
  "@/lib/pluggy/invoice-evidence": "export const readPluggyInvoiceEvidence = x => x;",
  "@/lib/cash-projection-cards": `
    export const cardDueDay = () => '2027-01-08';
    export const projectCardCommitments = (cards, today, endDay) => globalThis.cashProjectionFixture.cardProjection(cards, today, endDay);
  `,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../lib/cash-projection-data.ts", import.meta.url))],
  bundle: true,
  platform: "node",
  write: false,
  format: "esm",
  plugins: [
    {
      name: "cash-projection-stubs",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path }) =>
          Object.hasOwn(stubs, path) ? { path, namespace: "fixture" } : null,
        );
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { getCashProjection } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);
const amount = (value) => ({ toNumber: () => value });
const userId = "owner";
const accountId = "account";
const cardId = "card";
const salary = ["2026-09-25", "2026-10-25", "2026-11-25"].map((day) => ({
  accountId,
  description: "SALÁRIO Empresa",
  date: new Date(day),
  amount: amount(2500),
}));

function subscription(id, overrides = {}) {
  return {
    id,
    name: "Streamflix",
    plan: null,
    amount: amount(24.9),
    intervalUnit: "MONTH",
    intervalCount: 1,
    billingDay: 20,
    nextChargeDate: new Date("2026-12-20"),
    introKind: null,
    introAmount: null,
    introEndsAt: null,
    cardId: null,
    accountId,
    charges: [],
    ...overrides,
  };
}

function fixture({
  salaries = [],
  bank = [],
  subscriptions = [],
  cards = [],
  cardExpenses = [],
  bills = [],
  cardProjection,
} = {}) {
  globalThis.cashProjectionFixture = {
    bankAccount: {
      findMany: ({ where }) => {
        assert.deepEqual(where, { userId, archivedAt: null });
        return [
          { id: accountId, balance: amount(1000.01) },
          { id: "savings", balance: amount(10.25) },
        ];
      },
    },
    creditCard: {
      findMany: ({ where }) => {
        assert.deepEqual(where, { userId, archivedAt: null });
        return cards;
      },
    },
    transaction: {
      findMany: ({ where }) => {
        assert.equal(where.userId, userId);
        assert.equal(where.transferGroupId, null);
        if (where.kind === "ENTRADA") {
          assert.deepEqual(where.account, { userId, archivedAt: null });
          return salaries;
        }
        assert.deepEqual(where.accountId.in, [accountId, "savings"]);
        return bank;
      },
    },
    subscription: {
      findMany: ({ where }) => {
        assert.equal(where.userId, userId);
        assert.equal(where.status, "ACTIVE");
        return subscriptions;
      },
    },
    cardExpense: {
      findMany: ({ where }) => {
        assert.equal(where.userId, userId);
        assert.deepEqual(where.card, { userId, archivedAt: null });
        return cardExpenses;
      },
    },
    recurringEntry: {
      findMany: ({ where }) => {
        assert.equal(where.userId, userId);
        assert.deepEqual(where.kind, { in: ["SAIDA", "ENTRADA", "MOVIMENTACAO"] });
        assert.equal(where.endedAt, null);
        return bills;
      },
    },
    cardProjection: cardProjection ?? (() => ({ commitments: [], representedInvoices: new Map() })),
  };
}

test("uses a stable salary only for the horizon, keeps current balances and allows bounded date overrides", async () => {
  fixture({ salaries: salary });
  const inferred = await getCashProjection(userId);
  assert.equal(inferred.endDay, "2026-12-25");
  assert.equal(inferred.endSource, "salary");
  assert.equal(inferred.balanceCents, 101_026);
  assert.equal(inferred.accountCount, 2);
  assert.equal(inferred.latestDay, "2027-03-16");
  assert.equal((await getCashProjection(userId, "2027-01-10")).endSource, "manual");
  assert.equal((await getCashProjection(userId, "2027-04-01")).endSource, "salary");
  assert.equal((await getCashProjection(userId, "2027-02-31")).endSource, "salary");
  fixture({ salaries: [...salary, ...salary.map((row) => ({ ...row, accountId: "savings" }))] });
  assert.equal((await getCashProjection(userId)).endSource, "default");
});

test("counts only uncovered scheduled subscriptions and retains ambiguous matches", async () => {
  const recorded = {
    id: "bank-1",
    accountId,
    date: new Date("2026-12-20"),
    description: "Streamflix",
    amount: amount(-24.9),
    subscriptionCharge: null,
  };
  fixture({
    bank: [recorded],
    subscriptions: [
      subscription("same"),
      subscription("explicit", { name: "Radio", charges: [{ dueDate: new Date("2026-12-20") }] }),
      subscription("open", { name: "Music" }),
    ],
  });
  assert.deepEqual(
    (await getCashProjection(userId, "2026-12-30")).commitments.map(({ label }) => label),
    ["Music"],
  );
  fixture({ bank: [recorded], subscriptions: [subscription("one"), subscription("two")] });
  assert.equal((await getCashProjection(userId, "2026-12-30")).commitments.length, 2);
});

test("projects a subscription at the card due date and skips a known purchase in a represented bank invoice", async () => {
  const evidence = {
    rows: [
      {
        billId: "bill",
        externalId: "provider:purchase",
        description: "Streamflix",
        amountCents: 2490,
        kind: "purchase",
        date: "2026-12-15",
      },
    ],
    bills: [{ id: "bill", dueDate: "2027-01-08" }],
  };
  const card = {
    id: cardId,
    name: "Card",
    dueDay: 8,
    closingDay: 26,
    pluggyLink: { userId, itemId: "item", settings: { itemIds: ["item"] }, billReconciliationSnapshot: evidence },
  };
  const plan = subscription("card", {
    accountId: null,
    cardId,
    nextChargeDate: new Date("2026-12-15"),
    billingDay: 15,
  });
  fixture({ cards: [card], subscriptions: [plan] });
  assert.equal((await getCashProjection(userId, "2027-01-10")).commitments[0].day, "2027-01-08");
  fixture({
    cards: [card],
    subscriptions: [plan],
    cardProjection: (cards) => {
      assert.equal(cards[0].evidence, evidence);
      return { commitments: [], representedInvoices: new Map([[cardId, new Set(["2027-01"])]]) };
    },
  });
  assert.deepEqual((await getCashProjection(userId, "2027-01-10")).commitments, []);
});

test("a future manual card expense does not consume a projected subscription before it posts", async () => {
  const plan = subscription("card", { accountId: null, cardId });
  fixture({
    cards: [{ id: cardId, name: "Card", dueDay: 8, closingDay: 26 }],
    subscriptions: [plan],
    cardExpenses: [
      { id: "card-expense", cardId, description: "Streamflix", date: plan.nextChargeDate, amount: plan.amount },
    ],
  });
  const data = await getCashProjection(userId, "2027-01-10");
  assert.equal(data.commitments[0].kind, "subscription");
});

test("includes pending recurring bills up to the horizon and leaves resolved dates out", async () => {
  fixture({
    bills: [
      {
        id: "rent",
        description: "Rent",
        kind: "SAIDA",
        accountId,
        toAccountId: null,
        amount: amount(1500),
        frequency: "MONTH",
        anchorDay: 31,
        startDate: new Date("2026-11-01"),
        endDate: null,
        maxOccurrences: null,
        resumeOn: null,
        occurrences: [{ dueDate: new Date("2026-11-30") }],
      },
      {
        id: "power",
        description: "Power",
        kind: "SAIDA",
        accountId,
        toAccountId: null,
        amount: amount(180.5),
        frequency: "MONTH",
        anchorDay: 10,
        startDate: new Date("2026-11-01"),
        endDate: null,
        maxOccurrences: null,
        resumeOn: null,
        occurrences: [],
      },
    ],
  });
  const { commitments } = await getCashProjection(userId, "2027-01-31");
  assert.deepEqual(
    commitments.map(({ id, day, amountCents, kind }) => [id, day, amountCents, kind]),
    [
      ["bill:power:2026-12-10", "2026-12-10", 18_050, "bill"],
      ["bill:rent:2026-12-31", "2026-12-31", 150_000, "bill"],
      ["bill:power:2027-01-10", "2027-01-10", 18_050, "bill"],
      ["bill:rent:2027-01-31", "2027-01-31", 150_000, "bill"],
    ],
  );
});

function recurring(id, overrides) {
  return {
    id,
    description: id,
    kind: "ENTRADA",
    accountId,
    toAccountId: null,
    amount: amount(100),
    frequency: "MONTH",
    anchorDay: 10,
    startDate: new Date("2026-11-01"),
    endDate: null,
    maxOccurrences: null,
    resumeOn: null,
    occurrences: [],
    ...overrides,
  };
}

test("projects recurring income as inflow, nets own-account transfers to zero and keeps cross-boundary transfers", async () => {
  fixture({
    bills: [
      recurring("pay", { description: "Freelance", amount: amount(2000), anchorDay: 20 }),
      recurring("rent", { kind: "SAIDA", amount: amount(500), anchorDay: 21 }),
      recurring("save", { kind: "MOVIMENTACAO", toAccountId: "savings", amount: amount(300), anchorDay: 22 }),
      recurring("to-archived", { kind: "MOVIMENTACAO", toAccountId: "archived", amount: amount(70), anchorDay: 23 }),
      recurring("from-archived", {
        kind: "MOVIMENTACAO",
        accountId: "archived",
        toAccountId: accountId,
        amount: amount(40),
        anchorDay: 24,
      }),
      recurring("elsewhere", { accountId: "archived", amount: amount(999), anchorDay: 25 }),
    ],
  });
  const data = await getCashProjection(userId, "2026-12-31");
  assert.deepEqual(
    data.incomes.map(({ id, day, amountCents, kind }) => [id, day, amountCents, kind]),
    [
      ["income:pay:2026-12-20", "2026-12-20", 200_000, "income"],
      ["income:from-archived:2026-12-24", "2026-12-24", 4_000, "income"],
    ],
  );
  assert.deepEqual(
    data.commitments.map(({ id, amountCents }) => [id, amountCents]),
    [
      ["bill:rent:2026-11-21", 50_000],
      ["bill:to-archived:2026-11-23", 7_000],
      ["bill:rent:2026-12-21", 50_000],
      ["bill:to-archived:2026-12-23", 7_000],
    ],
  );
});

test("does not count overdue income and leaves the expected salary day itself outside", async () => {
  fixture({
    salaries: salary,
    bills: [
      recurring("late", { anchorDay: 5 }),
      recurring("salary", { description: "Salary", anchorDay: 25, amount: amount(2500) }),
      recurring("bonus", { description: "Bonus", anchorDay: 24, amount: amount(10) }),
    ],
  });
  const data = await getCashProjection(userId);
  assert.equal(data.endDay, "2026-12-25");
  assert.deepEqual(
    data.incomes.map(({ id }) => id),
    ["income:bonus:2026-12-24"],
  );
});
