import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../lib/subscription-schedule.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const exports = {};
vm.runInNewContext(outputText, { exports }, { filename: "subscription-schedule.ts" });
const { addInterval, chargeAmountOn, monthlyEquivalent, projectCharges, billingRule } = exports;

const plan = (overrides = {}) => ({
  amount: 39.9,
  intervalUnit: "MONTH",
  intervalCount: 1,
  billingDay: 31,
  nextChargeDate: "2026-01-31",
  introKind: null,
  introAmount: null,
  introEndsAt: null,
  ...overrides,
});

test("keeps the billing day when months are shorter", () => {
  assert.equal(addInterval("2026-01-31", "MONTH", 1, 31), "2026-02-28");
  assert.equal(addInterval("2026-02-28", "MONTH", 1, 31), "2026-03-31");
  assert.equal(addInterval("2028-02-29", "YEAR", 1, 29), "2029-02-28");
  assert.equal(addInterval("2026-12-02", "WEEK", 2, 2), "2026-12-16");
  assert.equal(addInterval("2026-11-15", "MONTH", 3, 15), "2027-02-15");
});

test("charges nothing during a free or prepaid period and the promo price during a discount", () => {
  assert.equal(chargeAmountOn(plan({ introKind: "FREE", introEndsAt: "2026-03-01" }), "2026-02-28"), 0);
  assert.equal(chargeAmountOn(plan({ introKind: "FREE", introEndsAt: "2026-03-01" }), "2026-03-01"), 39.9);
  assert.equal(
    chargeAmountOn(plan({ introKind: "DISCOUNT", introAmount: 9.9, introEndsAt: "2026-04-01" }), "2026-02-28"),
    9.9,
  );
});

test("normalizes the cost to a monthly average", () => {
  assert.equal(monthlyEquivalent(120, "YEAR", 1), 10);
  assert.equal(monthlyEquivalent(90, "MONTH", 3), 30);
  assert.equal(Math.round(monthlyEquivalent(12, "WEEK", 1) * 100) / 100, 52);
});

test("projects the upcoming charges inside a window", () => {
  const charges = projectCharges(
    plan({ introKind: "DISCOUNT", introAmount: 9.9, introEndsAt: "2026-03-15" }),
    "2026-01-01",
    "2026-04-30",
  );
  assert.equal(
    charges.map((charge) => `${charge.date}:${charge.amount}`).join(),
    ["2026-01-31:9.9", "2026-02-28:9.9", "2026-03-31:39.9", "2026-04-30:39.9"].join(),
  );
});

test("describes the billing rule", () => {
  assert.equal(billingRule("MONTH", 12, "2026-12-12"), "Todo dia 12");
  assert.equal(billingRule("YEAR", 3, "2027-03-03"), "Todo 3 de mar");
  assert.equal(billingRule("WEEK", 5, "2026-12-05"), "Todo sábado");
});
