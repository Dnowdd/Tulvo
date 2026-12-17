import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

async function load(path) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

const {
  budgetStatus,
  budgetProgress,
  parseMonthKey,
  monthKey,
  shiftMonth,
  compareMonths,
  monthBounds,
  isInMonth,
  rankByPressure,
} = await load("../lib/budget-math.ts");

test("status thresholds at 80% and 100%", () => {
  assert.equal(budgetStatus(0, 1000), "ok");
  assert.equal(budgetStatus(799.99, 1000), "ok");
  assert.equal(budgetStatus(800, 1000), "warning");
  assert.equal(budgetStatus(999.99, 1000), "warning");
  assert.equal(budgetStatus(1000, 1000), "over");
  assert.equal(budgetStatus(1500, 1000), "over");
});

test("thresholds are exact in cents, without float drift", () => {
  assert.equal(budgetStatus(0.1 + 0.7, 1), "warning");
  assert.equal(budgetStatus(0.7 + 0.1 + 0.2, 1), "over");
  assert.equal(budgetStatus(960, 1200), "warning");
});

test("progress reports percentage and remaining, negative when over", () => {
  assert.deepEqual(budgetProgress(300, 1200), { spent: 300, limit: 1200, pct: 25, remaining: 900, status: "ok" });
  const over = budgetProgress(1380.5, 1200);
  assert.equal(over.status, "over");
  assert.equal(over.remaining, -180.5);
  assert.ok(Math.abs(over.pct - 115.0417) < 0.001);
});

test("refunds larger than purchases never count as negative spending", () => {
  const progress = budgetProgress(-50, 500);
  assert.equal(progress.spent, 0);
  assert.equal(progress.pct, 0);
  assert.equal(progress.remaining, 500);
  assert.equal(progress.status, "ok");
});

test("month keys round-trip and reject garbage", () => {
  const fallback = { y: 2026, m: 11 };
  assert.deepEqual(parseMonthKey("2026-03", fallback), { y: 2026, m: 2 });
  assert.equal(monthKey({ y: 2026, m: 2 }), "2026-03");
  for (const bad of [undefined, null, "", "2026-13", "2026-00", "26-03", "2026-3", "abc"]) {
    assert.deepEqual(parseMonthKey(bad, fallback), fallback, String(bad));
  }
});

test("shifting months crosses year boundaries", () => {
  assert.deepEqual(shiftMonth({ y: 2026, m: 0 }, -1), { y: 2025, m: 11 });
  assert.deepEqual(shiftMonth({ y: 2026, m: 11 }, 1), { y: 2027, m: 0 });
  assert.ok(compareMonths({ y: 2027, m: 0 }, { y: 2026, m: 11 }) > 0);
  assert.equal(compareMonths({ y: 2026, m: 4 }, { y: 2026, m: 4 }), 0);
});

test("month bounds include the first day and exclude the next month", () => {
  const feb = { y: 2028, m: 1 };
  const { start, end } = monthBounds(feb);
  assert.equal(start.toISOString(), "2028-02-01T00:00:00.000Z");
  assert.equal(end.toISOString(), "2028-03-01T00:00:00.000Z");
  assert.equal(isInMonth(new Date("2028-02-29T00:00:00.000Z"), feb), true);
  assert.equal(isInMonth(new Date("2028-03-01T00:00:00.000Z"), feb), false);
  assert.equal(isInMonth(new Date("2028-01-31T00:00:00.000Z"), feb), false);
  const dec = monthBounds({ y: 2026, m: 11 });
  assert.equal(dec.end.toISOString(), "2027-01-01T00:00:00.000Z");
});

test("ranking puts budgets closest to or over the limit first", () => {
  const ranked = rankByPressure([
    { id: "a", pct: 40 },
    { id: "b", pct: 112 },
    { id: "c", pct: 85 },
  ]);
  assert.deepEqual(
    ranked.map((item) => item.id),
    ["b", "c", "a"],
  );
});
