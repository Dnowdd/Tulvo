import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakeDb, decimal, loadWithStubs } from "./fixtures/fake-prisma.mjs";

const delegated = [];
const tools = await loadWithStubs("../../lib/ai/finance-tools.ts", {
  "@/lib/net-worth": `export const computeNetWorth = async (userId) => {
    globalThis.delegated.push(["netWorth", userId]);
    return { total: userId === "user-a" ? 100 : 999999 };
  };`,
  "@/lib/cash-projection-data": `export const getCashProjection = async (userId) => {
    globalThis.delegated.push(["projection", userId]);
    return {
      today: "2026-03-20", endDay: "2026-04-05", latestDay: "2026-06-18", endSource: "salary",
      balanceCents: userId === "user-a" ? 500000 : 99999999, accountCount: 1, limitedCoverage: false,
      incomes: [{ id: "i1", label: userId + " salary", day: "2026-03-30", amountCents: 200000, confidence: "estimated", kind: "income" }],
      commitments: Array.from({ length: 55 }, (_, i) => ({
        id: "c" + i, label: userId + " bill " + i, day: "2026-03-25", amountCents: 1000, confidence: "confirmed", kind: "bill",
      })),
    };
  };`,
});
globalThis.delegated = delegated;

const day = (iso) => new Date(`${iso}T00:00:00Z`);

function seed() {
  const tables = {};
  const add = (model, row) => (tables[model] ??= []).push(row);
  for (const user of ["user-a", "user-b"]) {
    const mark = user === "user-a" ? "A" : "B-secret";
    const category = { id: `${user}-food`, userId: user, name: "Food", kind: "DESPESA", hue: 1 };
    const tag = { id: `${user}-trip`, userId: user, name: "trip", normalizedName: "trip", hue: 1 };
    const account = {
      id: `${user}-acc`,
      userId: user,
      name: "Checking",
      bank: "Bank",
      type: "CORRENTE",
      balance: decimal(1000),
      archivedAt: null,
    };
    const card = {
      id: `${user}-card`,
      userId: user,
      name: "Visa",
      brand: "visa",
      creditLimit: decimal(5000),
      dueDay: 10,
      closingDay: 3,
      archivedAt: null,
      expenses: [],
    };
    const merchant = { id: `${user}-ifood`, userId: null, name: "iFood" };
    add("category", category);
    add("tag", tag);
    add("bankAccount", account);
    add("creditCard", card);
    for (let i = 0; i < (user === "user-a" ? 150 : 5); i++) {
      add("transaction", {
        id: `${user}-tx-${i}`,
        userId: user,
        accountId: account.id,
        account,
        categoryId: category.id,
        category,
        merchantId: merchant.id,
        merchant,
        tags: [tag],
        description: `${mark} iFood order ${i}`,
        notes: null,
        amount: decimal(-10),
        date: day(`2026-03-${String((i % 28) + 1).padStart(2, "0")}`),
        kind: "SAIDA",
        transferGroupId: null,
      });
    }
    add("transaction", {
      id: `${user}-invoice`,
      userId: user,
      accountId: account.id,
      account,
      categoryId: null,
      category: null,
      merchantId: null,
      merchant: null,
      tags: [],
      description: "Pagamento fatura Visa",
      notes: null,
      amount: decimal(-300),
      date: day("2026-03-12"),
      kind: "SAIDA",
      transferGroupId: null,
    });
    add("cardExpense", {
      id: `${user}-ce`,
      userId: user,
      cardId: card.id,
      card,
      categoryId: category.id,
      category,
      merchantId: merchant.id,
      merchant,
      tags: [tag],
      description: `${mark} market`,
      amount: decimal(300),
      date: day("2026-03-05"),
      paidAt: null,
    });
    add("budget", {
      id: `${user}-budget`,
      userId: user,
      categoryId: category.id,
      limit: decimal(1000),
      createdAt: day("2026-01-01"),
      category,
    });
    add("subscription", {
      id: `${user}-sub`,
      userId: user,
      name: `${mark} Netflix`,
      plan: null,
      amount: decimal(55),
      intervalUnit: "MONTH",
      intervalCount: 1,
      billingDay: 25,
      nextChargeDate: day("2026-03-25"),
      status: "ACTIVE",
      canceledAt: null,
      introKind: null,
      introAmount: null,
      introEndsAt: null,
      charges: [
        { userId: user, dueDate: day("2025-06-25"), amount: decimal(45) },
        { userId: user, dueDate: day("2026-02-25"), amount: decimal(55) },
      ],
    });
    add("recurringEntry", {
      id: `${user}-rent`,
      userId: user,
      description: `${mark} rent`,
      amount: decimal(2000),
      kind: "SAIDA",
      frequency: "MONTH",
      anchorDay: 28,
      startDate: day("2026-01-28"),
      endDate: null,
      maxOccurrences: null,
      resumeOn: null,
      endedAt: null,
      account,
      occurrences: [
        { userId: user, dueDate: day("2026-01-28") },
        { userId: user, dueDate: day("2026-02-28") },
      ],
    });
    for (const model of ["goal", "cofrinho", "debt"])
      add(model, {
        id: `${user}-${model}`,
        userId: user,
        name: `${mark} ${model}`,
        target: decimal(1),
        current: decimal(1),
        monthly: decimal(1),
        balance: decimal(1),
        archivedAt: null,
        settledAt: null,
        kind: "OWE",
        counterpart: mark,
        amount: decimal(1),
        dueDate: null,
      });
  }
  return createFakeDb(tables);
}

function context(userId = "user-a") {
  return { userId, today: "2026-03-20", sources: [] };
}

const March = { from: "2026-03-01", to: "2026-03-31" };

const calls = {
  get_overview: {},
  search_transactions: { ...March, merchant: "ifood", category: "Food", tag: "#trip", account: "checking" },
  search_card_expenses: { ...March, merchant: "market", card: "visa" },
  aggregate_spending: { ...March, groupBy: "merchant" },
  monthly_cashflow: { months: 3 },
  list_budgets: { month: "2026-03" },
  list_upcoming_bills: { days: 30 },
  list_subscriptions: { status: "ALL", since: "2025-01-01" },
  cash_projection: {},
};

test("every tool only reads the current user's rows", async () => {
  for (const [name, input] of Object.entries(calls)) {
    globalThis.fakeDb = seed();
    delegated.length = 0;
    const result = await tools.runFinanceTool(context(), name, input);
    assert.equal(result.ok, true, `${name}: ${result.error}`);
    const json = JSON.stringify(result.data);
    assert.ok(
      !json.includes("B-secret") && !json.includes("user-b"),
      `${name} leaked another user's data: ${json.slice(0, 300)}`,
    );
    for (const call of globalThis.fakeDb.calls) {
      assert.equal(call.where?.userId, "user-a", `${name} queried ${call.model} without scoping to the user`);
    }
    for (const [, userId] of delegated) assert.equal(userId, "user-a");
  }
});

test("names of another user's categories, tags and accounts do not resolve", async () => {
  globalThis.fakeDb = seed();
  globalThis.fakeDb.tables.category.find((c) => c.userId === "user-b").name = "Secret B";
  const result = await tools.runFinanceTool(context(), "search_transactions", { ...March, category: "Secret B" });
  assert.equal(result.ok, true);
  assert.match(result.data.error, /Unknown category/);
  assert.deepEqual(result.data.known, ["Food"]);
});

test("totals only include the user's rows and skip invoice payments", async () => {
  globalThis.fakeDb = seed();
  const result = await tools.runFinanceTool(context(), "aggregate_spending", { ...March, groupBy: "category" });
  assert.equal(result.data.count, 151);
  assert.equal(result.data.total, 150 * 10 + 300);
  assert.deepEqual(result.data.groups, [{ key: "Food", total: 1800, count: 151 }]);
});

test("rejects invalid arguments before touching the database", async () => {
  const bad = [
    ["search_transactions", { from: "2026-02-30", to: "2026-03-01" }],
    ["search_transactions", { from: "2026-03-10", to: "2026-03-01" }],
    ["search_transactions", { from: "2020-01-01", to: "2026-03-01" }],
    ["search_transactions", { ...March, limit: 101 }],
    ["search_transactions", { ...March, limit: 0 }],
    ["search_transactions", { ...March, text: "x".repeat(81) }],
    ["search_transactions", { ...March, kind: "DELETE" }],
    ["search_card_expenses", { from: "03/01/2026", to: "2026-03-31" }],
    ["aggregate_spending", { ...March, groupBy: "user" }],
    ["aggregate_spending", { ...March }],
    ["monthly_cashflow", { months: 25 }],
    ["monthly_cashflow", { months: 1.5 }],
    ["list_budgets", { month: "2026-13" }],
    ["list_upcoming_bills", { days: 365 }],
    ["list_subscriptions", { status: "PAUSED" }],
    ["drop_tables", {}],
  ];
  for (const [name, input] of bad) {
    globalThis.fakeDb = seed();
    const result = await tools.runFinanceTool(context(), name, input);
    assert.equal(result.ok, false, `${name} accepted ${JSON.stringify(input)}`);
    assert.equal(globalThis.fakeDb.calls.length, 0);
  }
});

test("accepts every tool's documented arguments", () => {
  for (const [name, input] of Object.entries(calls)) {
    assert.equal(tools.toolInputs[name].safeParse(input).success, true, name);
  }
  assert.deepEqual(Object.keys(tools.toolInputs).sort(), Object.keys(calls).sort());
});

test("caps listed rows while counting every match", async () => {
  globalThis.fakeDb = seed();
  const plain = await tools.runFinanceTool(context(), "search_transactions", March);
  assert.equal(plain.data.count, 151);
  assert.equal(plain.data.shown.length, tools.TOOL_LIMITS.defaultRows);
  assert.equal(plain.data.truncated, true);
  const max = await tools.runFinanceTool(context(), "search_transactions", { ...March, limit: 100 });
  assert.equal(max.data.shown.length, 100);

  globalThis.fakeDb = seed();
  const projection = await tools.runFinanceTool(context(), "cash_projection", {});
  assert.equal(projection.data.commitments.length, tools.TOOL_LIMITS.commitments);
  assert.equal(projection.data.truncated, true);
  assert.equal(projection.data.committedUntil, 550);
  assert.equal(projection.data.expectedIncomeUntil, 2000);
  assert.equal(projection.data.freeAfterCommitments, 5000 - 550 + 2000);
  assert.deepEqual(projection.data.expectedIncome, [{ name: "user-a salary", amount: 2000, date: "2026-03-30" }]);
});

test("truncates long descriptions and groups beyond the top entries", () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({
    date: "2026-03-01",
    amount: 40 - i,
    source: "card",
    description: `Shop ${i}`,
    categoryId: `c${i}`,
    category: `Cat ${i}`,
    merchant: null,
    tags: [],
    holder: "Visa",
  }));
  const { groups, others } = tools.groupSpending(rows, "category");
  assert.equal(groups.length, tools.TOOL_LIMITS.groups);
  assert.equal(groups[0].key, "Cat 0");
  assert.deepEqual(others, { groups: 15, total: 120, count: 15 });
  const byTag = tools.groupSpending([{ ...rows[0], tags: ["a", "b"] }, rows[1]], "tag");
  assert.deepEqual(
    byTag.groups.map((g) => g.key),
    ["a", "b", null],
  );
});

test("records the data used, with a statement link for single-month queries", async () => {
  globalThis.fakeDb = seed();
  const ctx = context();
  await tools.runFinanceTool(ctx, "search_transactions", { ...March, merchant: "iFood", tag: "trip" });
  await tools.runFinanceTool(ctx, "search_transactions", { from: "2026-03-01", to: "2026-04-15" });
  await tools.runFinanceTool(ctx, "search_transactions", { ...March, kind: "SAIDA" });
  await tools.runFinanceTool(ctx, "search_card_expenses", March);
  assert.equal(ctx.sources[0].kind, "transactions");
  assert.equal(ctx.sources[0].count, 150);
  assert.equal(ctx.sources[0].href, "/extrato?mes=2026-03&q=iFood&tag=user-a-trip");
  assert.equal(ctx.sources[1].href, undefined);
  assert.equal(ctx.sources[2].href, undefined);
  assert.equal(ctx.sources[3].href, undefined);
});

test("subscriptions report the price history and the change", async () => {
  globalThis.fakeDb = seed();
  const result = await tools.runFinanceTool(context(), "list_subscriptions", { since: "2025-01-01" });
  const [sub] = result.data.subscriptions;
  assert.deepEqual(sub.charges, [
    { date: "2025-06-25", amount: 45 },
    { date: "2026-02-25", amount: 55 },
  ]);
  assert.equal(sub.changeSinceFirst, 10);
});

test("upcoming bills skip resolved occurrences and include subscriptions", async () => {
  globalThis.fakeDb = seed();
  const result = await tools.runFinanceTool(context(), "list_upcoming_bills", { days: 30 });
  assert.deepEqual(
    result.data.items.map((i) => [i.date, i.description]),
    [
      ["2026-03-25", "A Netflix"],
      ["2026-03-28", "A rent"],
    ],
  );
  assert.equal(result.data.totalToPay, 2055);
});

const sources = await loadWithStubs("../../lib/ai/sources.ts", {});

test("statement links only map whole calendar months", () => {
  assert.equal(sources.singleMonth("2026-02-01", "2026-02-28"), "2026-02");
  assert.equal(sources.singleMonth("2028-02-01", "2028-02-28"), null);
  assert.equal(sources.singleMonth("2028-02-01", "2028-02-29"), "2028-02");
  assert.equal(sources.singleMonth("2026-03-02", "2026-03-31"), null);
  assert.equal(sources.singleMonth("2026-03-01", "2026-04-30"), null);
  assert.equal(
    sources.statementHref({ ...March, q: "a&b", categoryId: "c1", tagId: "t1", cards: true }),
    "/extrato?mes=2026-03&q=a%26b&categoria=c1&tag=t1&cartao=1",
  );
  const merged = sources.mergeSources([
    { kind: "transactions", count: 2, ...March },
    { kind: "transactions", count: 5, ...March },
    ...Array.from({ length: 10 }, (_, i) => ({ kind: "budgets", count: i, from: `2026-0${(i % 9) + 1}-01` })),
  ]);
  assert.equal(merged.length, sources.MAX_SOURCES);
  assert.equal(merged[0].count, 5);
});
