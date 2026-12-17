import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWithStubs } from "./fixtures/fake-prisma.mjs";

const math = await loadWithStubs("../../lib/recap-math.ts", {});

const day = (iso) => new Date(`${iso}T00:00:00.000Z`);
const merchant = (id, name = id) => ({ id, name, color: null, iconPath: null, imageUrl: null });
const tx = (date, amount, extra = {}) => ({
  date: day(date),
  amount,
  kind: amount < 0 ? "SAIDA" : "ENTRADA",
  transferGroupId: null,
  savingsMove: false,
  description: "Compra",
  categoryName: null,
  merchant: null,
  ...extra,
});
const card = (date, amount, extra = {}) => ({
  date: day(date),
  amount,
  description: "Cartão",
  categoryName: null,
  merchant: null,
  ...extra,
});
const empty = {
  transactions: [],
  cardExpenses: [],
  subscriptionCharges: [],
  goals: [],
  jars: [],
  netWorth: [],
};

test("year boundaries are UTC calendar years", () => {
  assert.equal(math.inYear(day("2025-01-01"), 2025), true);
  assert.equal(math.inYear(day("2025-12-31"), 2025), true);
  assert.equal(math.inYear(day("2024-12-31"), 2025), false);
  assert.equal(math.inYear(day("2026-01-01"), 2025), false);
  const rows = math.spendingRows(
    [tx("2024-12-31", -10), tx("2025-01-01", -20), tx("2025-12-31", -30), tx("2026-01-01", -40)],
    [card("2024-12-31", 1), card("2025-06-15", 2)],
    2025,
  );
  assert.deepEqual(
    rows.map((row) => row.spent),
    [20, 30, 2],
  );
});

test("transfers, savings moves and invoice payments are not spending", () => {
  const rows = math.spendingRows(
    [
      tx("2025-03-01", -100),
      tx("2025-03-02", -200, { transferGroupId: "g1" }),
      tx("2025-03-03", -300, { kind: "MOVIMENTACAO" }),
      tx("2025-03-04", -400, { savingsMove: true }),
      tx("2025-03-05", -500, { description: "Pagamento fatura Nubank" }),
      tx("2025-03-06", 600),
    ],
    [],
    2025,
  );
  assert.deepEqual(
    rows.map((row) => row.spent),
    [100],
  );
  const income = math.incomeRows(
    [
      tx("2025-03-01", 1000),
      tx("2025-03-02", 500, { transferGroupId: "g1" }),
      tx("2025-03-03", 300, { savingsMove: true }),
      tx("2025-03-04", 50, { kind: "MOVIMENTACAO" }),
    ],
    2025,
  );
  assert.deepEqual(
    income.map((row) => row.amount),
    [1000],
  );
});

test("an empty year has no stats and is not enough for a story", () => {
  const recap = math.buildRecap({ year: 2025, today: day("2026-03-01"), ...empty });
  assert.equal(recap.enough, false);
  assert.equal(recap.entries, 0);
  assert.deepEqual(recap.totals, { spent: 0, income: 0, saved: 0, savingsRate: null });
  assert.equal(recap.mostMonth, null);
  assert.equal(recap.leastMonth, null);
  assert.deepEqual(recap.categories, []);
  assert.equal(recap.favoriteMerchant, null);
  assert.equal(recap.topMerchant, null);
  assert.equal(recap.biggestPurchase, null);
  assert.equal(recap.subscriptions, null);
  assert.deepEqual(recap.goalsReached, []);
  assert.equal(recap.jars, null);
  assert.equal(recap.netWorth, null);
  assert.equal(recap.inProgress, false);
});

test("totals, savings rate and the enough threshold", () => {
  const transactions = [tx("2025-01-05", 5000), tx("2025-02-05", 5000)];
  for (let i = 0; i < 20; i++) transactions.push(tx(`2025-0${(i % 4) + 1}-10`, -100));
  const recap = math.buildRecap({ year: 2025, today: day("2026-01-10"), ...empty, transactions });
  assert.equal(recap.totals.spent, 2000);
  assert.equal(recap.totals.income, 10000);
  assert.equal(recap.totals.saved, 8000);
  assert.equal(recap.totals.savingsRate, 0.8);
  assert.equal(recap.enough, true);
  const thin = math.buildRecap({
    year: 2025,
    today: day("2026-01-10"),
    ...empty,
    transactions: transactions.slice(0, 12),
  });
  assert.equal(thin.enough, false);
});

test("most and least spending months skip empty months and break ties by the earliest month", () => {
  const rows = math.spendingRows(
    [
      tx("2025-02-01", -300),
      tx("2025-04-01", -300),
      tx("2025-06-01", -50),
      tx("2025-09-01", -50),
      tx("2025-11-01", -80),
    ],
    [],
    2025,
  );
  const months = math.monthTotals(rows);
  assert.deepEqual(math.extremeMonths(months, 11), { most: 1, least: 5 });
  assert.deepEqual(math.extremeMonths(months, 3), { most: 1, least: 3 });
  assert.deepEqual(math.extremeMonths(months, 1), { most: 1, least: null });
  assert.equal(math.lastMonth(2026, day("2026-12-17")), 11);
  assert.equal(math.lastMonth(2026, day("2026-05-02")), 4);
  assert.equal(math.lastMonth(2025, day("2026-05-02")), 11);
});

test("top categories rank by spending with shares and ties by name", () => {
  const rows = math.spendingRows(
    [
      tx("2025-01-01", -100, { categoryName: "Moradia" }),
      tx("2025-01-02", -100, { categoryName: "Lazer" }),
      tx("2025-01-03", -200, { categoryName: "Mercado" }),
      tx("2025-01-04", -100),
    ],
    [card("2025-01-05", -20, { categoryName: "Mercado" })],
    2025,
  );
  const top = math.topCategories(rows, 3);
  assert.deepEqual(
    top.map((row) => [row.name, row.spent]),
    [
      ["Mercado", 180],
      ["Lazer", 100],
      ["Moradia", 100],
    ],
  );
  assert.equal(Math.round(top[0].share * 1000), 375);
});

test("favorite merchant counts visits, top merchant counts money, ties are deterministic", () => {
  const cafe = merchant("m1", "Café");
  const bakery = merchant("m2", "Padaria");
  const store = merchant("m3", "Loja");
  const rows = math.spendingRows(
    [
      tx("2025-01-01", -10, { merchant: cafe }),
      tx("2025-01-02", -10, { merchant: cafe }),
      tx("2025-01-03", -12, { merchant: bakery }),
      tx("2025-01-04", -8, { merchant: bakery }),
      tx("2025-01-05", -500, { merchant: store }),
      tx("2025-01-06", -1000),
    ],
    [card("2025-01-07", -50, { merchant: store })],
    2025,
  );
  const stats = math.merchantStats(rows);
  assert.equal(stats.favorite.merchant.name, "Café");
  assert.equal(stats.favorite.visits, 2);
  assert.equal(stats.top.merchant.name, "Loja");
  assert.equal(stats.top.spent, 500);
  assert.equal(stats.top.visits, 1);
});

test("biggest purchase ignores entries that repeat across months", () => {
  const rows = math.spendingRows(
    [
      tx("2025-01-08", -2000, { description: "Aluguel" }),
      tx("2025-02-08", -2000, { description: "Aluguel" }),
      tx("2025-03-08", -2000, { description: "Aluguel" }),
      tx("2025-05-01", -900, { description: "Pintor da sala" }),
    ],
    [card("2025-06-01", 900, { description: "Airbnb", merchant: merchant("m9", "Airbnb") })],
    2025,
  );
  const purchase = math.biggestPurchase(rows);
  assert.equal(purchase.description, "Pintor da sala");
  assert.equal(purchase.amount, 900);
  assert.equal(purchase.date, "2025-05-01");
  const onlyRecurring = math.biggestPurchase(rows.slice(0, 3));
  assert.equal(onlyRecurring.description, "Aluguel");
  assert.equal(onlyRecurring.date, "2025-01-08");
});

test("subscription charges are summed inside the year", () => {
  const charges = [
    { date: day("2024-12-14"), amount: 40, subscriptionId: "a" },
    { date: day("2025-01-14"), amount: 44.9, subscriptionId: "a" },
    { date: day("2025-02-14"), amount: 44.9, subscriptionId: "a" },
    { date: day("2025-02-21"), amount: 34.9, subscriptionId: "b" },
  ];
  assert.deepEqual(math.subscriptionTotals(charges, 2025), { total: 124.7, charges: 3, services: 2 });
  assert.equal(math.subscriptionTotals(charges, 2023), null);
});

test("savings jars and goals are measured between Jan 1 and Dec 31", () => {
  const jar = {
    balance: 1500,
    movements: [
      { date: day("2024-06-01"), amount: 500, kind: "GUARDAR" },
      { date: day("2025-03-01"), amount: 1200, kind: "GUARDAR" },
      { date: day("2025-04-01"), amount: 300, kind: "RESGATAR" },
      { date: day("2026-02-01"), amount: 100, kind: "GUARDAR" },
    ],
  };
  assert.equal(math.jarBalanceAt(jar, math.yearStart(2025)), 500);
  assert.deepEqual(math.jarGrowth([jar], 2025), { start: 500, end: 1400, growth: 900, deposited: 1200 });
  const goals = [
    { name: "Trip", target: 1000, current: 0, updatedAt: day("2024-01-01"), jars: [jar] },
    { name: "Laptop", target: 800, current: 800, updatedAt: day("2025-07-01"), jars: [] },
    { name: "Car", target: 800, current: 800, updatedAt: day("2026-02-01"), jars: [] },
    { name: "House", target: 9000, current: 100, updatedAt: day("2025-07-01"), jars: [] },
  ];
  assert.deepEqual(math.goalsReached(goals, 2025), ["Trip", "Laptop"]);
});

test("net worth change runs from the last value before Jan 1 to the last value in the year", () => {
  const points = [
    { date: "2024-11-30", total: 900 },
    { date: "2024-12-31", total: 1000 },
    { date: "2025-03-10", total: 1300 },
    { date: "2025-12-20", total: 1500 },
    { date: "2026-01-02", total: 9000 },
  ];
  const change = math.netWorthChange(points, 2025, 11);
  assert.equal(change.start, 1000);
  assert.equal(change.end, 1500);
  assert.equal(change.change, 500);
  assert.equal(change.changePct, 0.5);
  assert.equal(change.series.length, 13);
  assert.deepEqual(change.series.slice(0, 4), [1000, 1000, 1000, 1300]);
  assert.equal(change.series.at(-1), 1500);
  assert.equal(math.netWorthChange([{ date: "2025-05-01", total: 10 }], 2025, 11), null);
});

test("year options, default year and banner window", () => {
  assert.deepEqual(math.recapYears(day("2024-05-02"), day("2026-12-17")), [2026, 2025, 2024]);
  assert.deepEqual(math.recapYears(null, day("2026-12-17")), [2026]);
  assert.equal(math.defaultRecapYear(day("2026-12-17")), 2026);
  assert.equal(math.defaultRecapYear(day("2027-01-10")), 2026);
  assert.equal(math.parseRecapYear("2025", [2026, 2025], day("2026-12-17")), 2025);
  assert.equal(math.parseRecapYear("1999", [2026, 2025], day("2026-12-17")), 2026);
  assert.equal(math.parseRecapYear(undefined, [2027], day("2027-01-10")), 2027);
  assert.equal(math.recapBannerYear(day("2026-12-01")), 2026);
  assert.equal(math.recapBannerYear(day("2027-01-31")), 2026);
  assert.equal(math.recapBannerYear(day("2026-11-30")), null);
});
