import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: ["lib/pluggy/statement-coverage.ts"],
  absWorkingDir: fileURLToPath(new URL("..", import.meta.url)),
  platform: "node",
  bundle: true,
  write: false,
  format: "esm",
});
const { normalizePluggyCoverageRange, parseCoverageDay, pluggyCoverageLimits, summarizePluggyCoverage } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const range = { from: "2026-12-01", to: "2026-12-14" };

function run(from, to, overrides) {
  return {
    status: "success",
    startedAt: new Date("2026-12-14T15:00:00Z"),
    finishedAt: new Date("2026-12-14T15:01:00Z"),
    fromDay: new Date(from),
    toDay: new Date(to),
    error: null,
    issue: null,
    ...overrides,
  };
}

test("strict coverage calendar rejects impossible dates and uses the current São Paulo day", () => {
  assert.equal(parseCoverageDay("2024-02-29")?.toISOString(), "2024-02-29T00:00:00.000Z");
  for (const invalid of ["2026-02-29", "2026-11-31", "2026-12-1", "2026-12-01T00:00:00Z", "0000-01-01", 20261201]) {
    assert.equal(parseCoverageDay(invalid), null);
  }
  const now = new Date("2026-12-14T02:59:59Z");
  const limits = pluggyCoverageLimits(now);
  assert.deepEqual(limits, { from: "2025-12-13", to: "2026-12-13" });
  assert.equal(pluggyCoverageLimits(new Date("2026-12-14T03:00:00Z")).to, "2026-12-14");
  assert.deepEqual(normalizePluggyCoverageRange(undefined, now), {
    range: { from: "2026-11-14", to: "2026-12-13" },
    adjusted: false,
    limits,
  });
});

test("coverage clamps valid ranges and falls back for invalid or reversed ranges", () => {
  const now = new Date("2026-12-14T15:00:00Z");
  const limits = pluggyCoverageLimits(now);
  assert.deepEqual(normalizePluggyCoverageRange({ from: "2025-01-01", to: "2027-01-01" }, now), {
    range: limits,
    adjusted: true,
    limits,
  });
  for (const invalid of [{ from: "2026-12-02", to: "2026-12-01" }, { from: "2026-11-31" }]) {
    assert.deepEqual(normalizePluggyCoverageRange(invalid, now), {
      range: { from: "2026-11-15", to: "2026-12-14" },
      adjusted: true,
      limits,
    });
  }
  assert.deepEqual(normalizePluggyCoverageRange(range, now), { range, adjusted: false, limits });
});

test("coverage merges overlap and adjacent complete windows, clips runs and counts inclusive gaps", () => {
  const summary = summarizePluggyCoverage(range, [
    run("2026-12-10", "2026-12-11"),
    run("2026-11-28", "2026-12-01"),
    run("2026-12-02", "2026-12-03"),
    run("2026-12-03", "2026-12-04"),
    run("2026-12-13", "2026-12-17"),
    run("2026-12-04", "2026-12-04"),
    run("2026-11-07", "2026-11-28"),
  ]);
  assert.deepEqual(summary, {
    windows: [
      { from: "2026-12-01", to: "2026-12-04" },
      { from: "2026-12-10", to: "2026-12-11" },
      { from: "2026-12-13", to: "2026-12-14" },
    ],
    gaps: [
      { from: "2026-12-05", to: "2026-12-09" },
      { from: "2026-12-12", to: "2026-12-12" },
    ],
    coveredDays: 8,
    totalDays: 14,
  });
});

test("only complete success contributes to coverage and a complete empty statement still counts", () => {
  const incomplete = [
    ...["partial", "failed", "blocked", "running"].map((status) => run(range.from, range.to, { status })),
    run(range.from, range.to, { finishedAt: null }),
    run(range.from, range.to, { trigger: "consultation" }),
    run(range.from, range.to, { finishedAt: new Date("2026-12-13") }),
    run(range.from, range.to, { error: "provider error" }),
    run(range.from, range.to, { issue: "lagging" }),
    run(range.to, range.from),
  ];
  assert.deepEqual(summarizePluggyCoverage(range, incomplete), {
    windows: [],
    gaps: [range],
    coveredDays: 0,
    totalDays: 14,
  });
  assert.deepEqual(summarizePluggyCoverage(range, [...incomplete, run(range.from, range.to, { added: 0 })]), {
    windows: [range],
    gaps: [],
    coveredDays: 14,
    totalDays: 14,
  });
});
