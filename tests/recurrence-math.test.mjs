import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/recurrence-math.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
});
const {
  occurrencesBetween,
  pendingOccurrences,
  firstOccurrence,
  nextOccurrence,
  lastOccurrence,
  billBucket,
  billTotals,
  isValidRule,
} = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const rule = (overrides) => ({
  frequency: "MONTH",
  anchorDay: 1,
  startDate: "2026-01-01",
  endDate: null,
  maxOccurrences: null,
  ...overrides,
});

test("monthly on day 31 falls back to the last day of shorter months", () => {
  assert.deepEqual(occurrencesBetween(rule({ anchorDay: 31, startDate: "2026-01-01" }), "2026-01-01", "2026-05-31"), [
    "2026-01-31",
    "2026-02-28",
    "2026-03-31",
    "2026-04-30",
    "2026-05-31",
  ]);
  assert.deepEqual(occurrencesBetween(rule({ anchorDay: 30, startDate: "2028-01-15" }), "2028-01-01", "2028-03-31"), [
    "2028-01-30",
    "2028-02-29",
    "2028-03-30",
  ]);
  assert.deepEqual(occurrencesBetween(rule({ anchorDay: 29, startDate: "2027-02-01" }), "2027-02-01", "2027-03-31"), [
    "2027-02-28",
    "2027-03-29",
  ]);
});

test("monthly first occurrence waits for the anchor day on or after the start", () => {
  assert.equal(firstOccurrence(rule({ anchorDay: 5, startDate: "2026-03-10" })), "2026-04-05");
  assert.equal(firstOccurrence(rule({ anchorDay: 10, startDate: "2026-03-10" })), "2026-03-10");
  assert.equal(firstOccurrence(rule({ anchorDay: 31, startDate: "2026-04-30" })), "2026-04-30");
});

test("monthly series do not drift after a short month", () => {
  const dates = occurrencesBetween(rule({ anchorDay: 31, startDate: "2026-01-31" }), "2026-01-01", "2026-12-31");
  assert.equal(dates.length, 12);
  assert.equal(dates.at(-1), "2026-12-31");
  assert.ok(dates.includes("2026-08-31"));
});

test("weekly series land on the chosen weekday", () => {
  const weekly = rule({ frequency: "WEEK", anchorDay: 5, startDate: "2026-12-01" });
  assert.deepEqual(occurrencesBetween(weekly, "2026-12-01", "2026-12-31"), [
    "2026-12-04",
    "2026-12-11",
    "2026-12-18",
    "2026-12-25",
  ]);
  assert.deepEqual(occurrencesBetween(weekly, "2026-12-19", "2027-01-08"), ["2026-12-25", "2027-01-01", "2027-01-08"]);
  assert.equal(firstOccurrence(rule({ frequency: "WEEK", anchorDay: 2, startDate: "2026-12-01" })), "2026-12-01");
});

test("yearly series keep the date and move Feb 29 to Feb 28 outside leap years", () => {
  const leap = rule({ frequency: "YEAR", anchorDay: 29, startDate: "2024-02-29" });
  assert.deepEqual(occurrencesBetween(leap, "2024-01-01", "2028-12-31"), [
    "2024-02-29",
    "2025-02-28",
    "2026-02-28",
    "2027-02-28",
    "2028-02-29",
  ]);
  assert.deepEqual(
    occurrencesBetween(rule({ frequency: "YEAR", anchorDay: 15, startDate: "2025-08-15" }), "2026-01-01", "2027-12-31"),
    ["2026-08-15", "2027-08-15"],
  );
});

test("series end by date, inclusive", () => {
  const ending = rule({ anchorDay: 10, startDate: "2026-01-01", endDate: "2026-04-10" });
  assert.deepEqual(occurrencesBetween(ending, "2026-01-01", "2026-12-31"), [
    "2026-01-10",
    "2026-02-10",
    "2026-03-10",
    "2026-04-10",
  ]);
  assert.equal(lastOccurrence(ending), "2026-04-10");
  assert.equal(nextOccurrence(ending, "2026-04-11"), null);
});

test("series end after a number of occurrences, counted from the start", () => {
  const counted = rule({ anchorDay: 10, startDate: "2026-01-01", maxOccurrences: 3 });
  assert.deepEqual(occurrencesBetween(counted, "2026-01-01", "2027-12-31"), ["2026-01-10", "2026-02-10", "2026-03-10"]);
  assert.deepEqual(occurrencesBetween(counted, "2026-03-01", "2027-12-31"), ["2026-03-10"]);
  assert.equal(lastOccurrence(counted), "2026-03-10");
  const weekly = rule({ frequency: "WEEK", anchorDay: 1, startDate: "2026-12-07", maxOccurrences: 2 });
  assert.deepEqual(occurrencesBetween(weekly, "2026-12-01", "2027-03-01"), ["2026-12-07", "2026-12-14"]);
});

test("resolved and pre-resume dates are not pending", () => {
  const monthly = rule({ anchorDay: 5, startDate: "2026-01-01", resumeOn: "2026-03-01" });
  assert.deepEqual(pendingOccurrences(monthly, new Set(["2026-04-05"]), "2026-01-01", "2026-06-30"), [
    "2026-03-05",
    "2026-05-05",
    "2026-06-05",
  ]);
  assert.equal(nextOccurrence(monthly, "2026-04-01", new Set(["2026-04-05"])), "2026-05-05");
});

test("rejects impossible anchors", () => {
  assert.equal(isValidRule(rule({ anchorDay: 0 })), false);
  assert.equal(isValidRule(rule({ anchorDay: 32 })), false);
  assert.equal(isValidRule(rule({ frequency: "WEEK", anchorDay: 7 })), false);
  assert.deepEqual(occurrencesBetween(rule({ anchorDay: 40 }), "2026-01-01", "2026-12-31"), []);
});

test("buckets and totals for the bills view", () => {
  assert.equal(billBucket("2026-12-16", "2026-12-17"), "overdue");
  assert.equal(billBucket("2026-12-17", "2026-12-17"), "today");
  assert.equal(billBucket("2026-12-24", "2026-12-17"), "week");
  assert.equal(billBucket("2026-12-25", "2026-12-17"), "later");
  assert.deepEqual(
    billTotals([
      { kind: "SAIDA", amountCents: 150_000 },
      { kind: "SAIDA", amountCents: 9_990 },
      { kind: "ENTRADA", amountCents: 500_000 },
    ]),
    { payCents: 159_990, receiveCents: 500_000, netCents: 340_010 },
  );
});
