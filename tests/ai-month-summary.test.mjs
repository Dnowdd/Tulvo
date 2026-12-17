import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakeDb, decimal, loadWithStubs } from "./fixtures/fake-prisma.mjs";

const stubs = {
  "@/lib/net-worth": "export const computeNetWorth = async () => ({});",
  "@/lib/cash-projection-data": "export const getCashProjection = async () => ({ commitments: [] });",
};
const math = await loadWithStubs("../../lib/ai/month-summary-math.ts", {});
const server = await loadWithStubs("../../lib/ai/month-summary.ts", stubs);
const exporter = await loadWithStubs("../../lib/account-export.ts", stubs);

test("resolves the summary month and never goes into the future", () => {
  assert.equal(math.resolveSummaryMonth(undefined, "2026-03-20"), "2026-03");
  assert.equal(math.resolveSummaryMonth("2026-02", "2026-03-20"), "2026-02");
  assert.equal(math.resolveSummaryMonth("2026-04", "2026-03-20"), "2026-03");
  assert.equal(math.resolveSummaryMonth("2026-13", "2026-03-20"), "2026-03");
  assert.equal(math.resolveSummaryMonth("../../etc", "2026-03-20"), "2026-03");
  assert.deepEqual(math.summaryMonthOptions("2026-01-05"), ["2026-01", "2025-12"]);
  assert.equal(math.shiftMonthKey("2026-01", -3), "2025-10");
  assert.deepEqual(math.monthDays("2028-02"), { from: "2028-02-01", to: "2028-02-29", days: 29 });
});

test("the cache key is one row per user per month", () => {
  assert.deepEqual(math.summaryCacheKey("user-a", "2026-03"), { userId_month: { userId: "user-a", month: "2026-03" } });
  assert.notDeepEqual(math.summaryCacheKey("user-a", "2026-03"), math.summaryCacheKey("user-b", "2026-03"));
  assert.notDeepEqual(math.summaryCacheKey("user-a", "2026-03"), math.summaryCacheKey("user-a", "2026-02"));
  assert.throws(() => math.summaryCacheKey("", "2026-03"));
  assert.throws(() => math.summaryCacheKey("user-a", "2026-3"));
});

test("fingerprints are stable across key order and change with the data", () => {
  const a = math.fingerprintOf({ tx: [3, "10.00", new Date("2026-03-01T00:00:00Z")], budgets: [1, "500", null] });
  const b = math.fingerprintOf({ budgets: [1, "500", null], tx: [3, "10.00", new Date("2026-03-01T00:00:00Z")] });
  const c = math.fingerprintOf({ tx: [4, "10.00", new Date("2026-03-01T00:00:00Z")], budgets: [1, "500", null] });
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^v1:[0-9a-f]{8}$/);
});

test("regeneration has a cooldown and the stale state compares data and language", () => {
  const now = new Date("2026-03-20T12:00:00Z");
  assert.equal(math.canRegenerate(null, now), true);
  assert.equal(math.canRegenerate(new Date("2026-03-20T11:59:30Z"), now), false);
  assert.equal(math.canRegenerate(new Date("2026-03-20T11:59:00Z"), now), true);
  assert.deepEqual(math.summaryState(null, "x", "en-US"), {
    cached: false,
    dataChanged: false,
    languageChanged: false,
  });
  assert.deepEqual(math.summaryState({ fingerprint: "x", locale: "pt-BR" }, "y", "en-US"), {
    cached: true,
    dataChanged: true,
    languageChanged: true,
  });
});

const row = (date, amount, categoryId, description = "x") => ({
  date,
  amount,
  description,
  categoryId,
  category: categoryId ? categoryId.toUpperCase() : null,
  merchant: null,
});

test("builds month facts with changes, unusual transactions and budgets", () => {
  const rows = [
    ...["2025-12-05", "2026-01-05", "2026-02-05", "2026-02-15"].map((d) => row(d, 100, "food")),
    row("2026-02-10", 200, "fun"),
    row("2026-03-02", 120, "food"),
    row("2026-03-03", 600, "food", "Fancy dinner"),
    row("2026-03-04", 50, null),
  ];
  const facts = math.buildMonthFacts({
    month: "2026-03",
    today: "2026-03-20",
    rows,
    truncated: false,
    income: { total: 5000, previous: 4800 },
    budgets: [{ category: "Food", categoryId: "food", limit: 500, spent: 720, pct: 144, status: "over" }],
  });
  assert.equal(facts.previousMonth, "2026-02");
  assert.equal(facts.inProgress, true);
  assert.equal(facts.daysCovered, 20);
  assert.deepEqual(facts.spending, { total: 770, previous: 400, change: 370, changePct: 92.5, count: 3 });
  assert.deepEqual(
    facts.biggestChanges.map((c) => [c.name, c.change]),
    [
      ["FOOD", 520],
      ["FUN", -200],
      [null, 50],
    ],
  );
  assert.deepEqual(facts.unusual, [
    { date: "2026-03-03", description: "Fancy dinner", category: "FOOD", amount: 600, typical: 100, ratio: 6 },
  ]);
  assert.equal(facts.largest[0].amount, 600);
  assert.equal(facts.budgets[0].status, "over");
});

test("drops narrative sentences that cite amounts not in the facts", () => {
  const facts = { spending: { total: 1234.56, previous: 1000, changePct: 23.5 }, categories: [{ total: 300 }] };
  const pt = math.scrubNarrative(
    "Você gastou R$ 1.234,56 em março, 23,5% a mais. Mercado somou R$ 300. Você vai economizar R$ 9.999 no ano. Corte 2 pedidos por semana.",
    facts,
    "pt-BR",
  );
  assert.equal(pt.dropped, 1);
  assert.equal(
    pt.text,
    "Você gastou R$ 1.234,56 em março, 23,5% a mais. Mercado somou R$ 300. Corte 2 pedidos por semana.",
  );
  const en = math.scrubNarrative("You spent R$1,234.56 in 2026. That is R$ 777.10 above average!", facts, "en-US");
  assert.equal(en.text, "You spent R$1,234.56 in 2026.");
  const mixed = math.scrubNarrative("You spent R$ 1.234,56 so far. Then R$ 4.321,00 more.", facts, "en-US");
  assert.equal(mixed.text, "You spent R$ 1.234,56 so far.");
  assert.deepEqual(math.parseLocaleNumbers("R$ 1.234,56 e 2026-03-05", "pt-BR"), [1234.56]);
  assert.deepEqual(math.parseLocaleNumbers("R$1,234.56 and 1.5", "en-US"), [1234.56, 1.5]);
});

function seed() {
  const tables = { transaction: [], cardExpense: [], budget: [], monthlySummary: [], category: [], user: [] };
  for (const user of ["user-a", "user-b"]) {
    const mark = user === "user-a" ? "A" : "B-secret";
    const category = { id: `${user}-food`, userId: user, name: "Food", hue: 1 };
    tables.user.push({ id: user, name: user, email: `${user}@x.dev` });
    tables.category.push(category);
    tables.budget.push({
      id: `${user}-b`,
      userId: user,
      categoryId: category.id,
      limit: decimal(500),
      createdAt: new Date(),
      updatedAt: new Date(),
      category,
    });
    tables.transaction.push(
      {
        id: `${user}-in`,
        userId: user,
        kind: "ENTRADA",
        transferGroupId: null,
        amount: decimal(user === "user-a" ? 5000 : 99999),
        date: new Date("2026-03-05T00:00:00Z"),
        description: "Salary",
        updatedAt: new Date("2026-03-05T00:00:00Z"),
        tags: [],
        category: null,
        merchant: null,
        account: { name: "Checking" },
      },
      {
        id: `${user}-out`,
        userId: user,
        kind: "SAIDA",
        transferGroupId: null,
        amount: decimal(-80),
        date: new Date("2026-03-06T00:00:00Z"),
        description: `${mark} market`,
        updatedAt: new Date("2026-03-06T00:00:00Z"),
        tags: [],
        categoryId: category.id,
        category,
        merchant: null,
        account: { name: "Checking" },
      },
    );
  }
  return createFakeDb(tables);
}

test("loads facts and the fingerprint only from the current user's rows", async () => {
  globalThis.fakeDb = seed();
  const facts = await server.loadMonthFacts("user-a", "2026-03", "2026-03-20");
  await server.monthFingerprint("user-a", "2026-03");
  assert.ok(!JSON.stringify(facts).includes("B-secret"));
  assert.equal(facts.income.total, 5000);
  assert.equal(facts.spending.total, 80);
  for (const call of globalThis.fakeDb.calls) assert.equal(call.where?.userId, "user-a", call.model);
});

test("caches one summary per user and month, and regenerating replaces it", async () => {
  globalThis.fakeDb = seed();
  const base = { locale: "en-US", model: "claude-haiku-5-5", facts: { month: "2026-03" }, fingerprint: "v1:1" };
  await server.saveMonthSummary("user-a", {
    ...base,
    month: "2026-03",
    narrative: { headline: "A1", overview: "", suggestions: [] },
  });
  await server.saveMonthSummary("user-b", {
    ...base,
    month: "2026-03",
    narrative: { headline: "B1", overview: "", suggestions: [] },
  });
  await server.saveMonthSummary("user-a", {
    ...base,
    month: "2026-02",
    narrative: { headline: "A0", overview: "", suggestions: [] },
  });
  await server.saveMonthSummary("user-a", {
    ...base,
    month: "2026-03",
    narrative: { headline: "A2", overview: "", suggestions: [] },
  });
  const rows = globalThis.fakeDb.tables.monthlySummary;
  assert.equal(rows.length, 3);
  assert.equal((await server.readMonthSummary("user-a", "2026-03")).narrative.headline, "A2");
  assert.equal((await server.readMonthSummary("user-b", "2026-03")).narrative.headline, "B1");
  assert.equal(await server.readMonthSummary("user-b", "2026-02"), null);

  const dto = await server.getMonthSummary("user-a", "2026-03", "pt-BR");
  assert.equal(dto.narrative.headline, "A2");
  assert.equal(dto.languageChanged, true);
  assert.equal(dto.dataChanged, true);
});

test("the data export includes only the user's cached summaries", async () => {
  globalThis.fakeDb = seed();
  const base = { locale: "en-US", model: "m", facts: {}, narrative: {}, fingerprint: "v1:1" };
  await server.saveMonthSummary("user-a", { ...base, month: "2026-03" });
  await server.saveMonthSummary("user-b", { ...base, month: "2026-03" });
  const data = await exporter.exportUserData("user-a");
  assert.equal(data.monthlySummaries.length, 1);
  assert.equal(data.monthlySummaries[0].userId, "user-a");
});
