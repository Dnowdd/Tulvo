import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/sync-history.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const { historyStatus, historyTrigger, readHistoryEntries, storedHistoryEntries, successfulRunStatus } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

function movement(status, id) {
  return {
    kind: "bank",
    status,
    id,
    date: "2026-12-13",
    description: "Store receipt",
    amountCents: -1250,
    externalId: "provider-ledger-reference",
    raw: { credential: "fixture-value" },
  };
}

test("history retains affected local records and removes provider IDs from read DTOs", () => {
  const stored = storedHistoryEntries([
    movement("known", "local-known"),
    movement("review", null),
    movement("matched", "local-matched"),
    movement("created", "local-created"),
  ]);
  assert.deepEqual(
    stored.entries.map(({ status }) => status),
    ["matched", "created", "known", "review"],
  );
  assert.deepEqual(
    stored.entries.map(({ externalId }) => externalId ?? null),
    ["provider-ledger-reference", "provider-ledger-reference", null, null],
  );
  assert.ok(stored.entries.every((row) => !("raw" in row)));

  const detail = readHistoryEntries(JSON.parse(JSON.stringify(stored)));
  assert.equal(detail.entryCount, 4);
  assert.equal(detail.entriesTruncated, false);
  assert.ok(detail.entries.every((row) => !("externalId" in row)));
  assert.deepEqual(
    detail.entries.map(({ id }) => id),
    ["local-matched", "local-created", "local-known", null],
  );
});

test("a bulky review is truncated without hiding entries created or matched in the run", () => {
  const rows = Array.from({ length: 1500 }, () => movement("review", null));
  rows.push(movement("created", "local-created"));
  const detail = readHistoryEntries(storedHistoryEntries(rows));
  assert.equal(detail.entryCount, 1501);
  assert.equal(detail.entries.length, 1500);
  assert.equal(detail.entriesTruncated, true);
  assert.equal(detail.entries[0].id, "local-created");
  assert.deepEqual(readHistoryEntries({ entries: [{ ...movement("review", null), date: "2026-02-30" }] }).entries, []);
});

test("distinguishes successful, partial, blocked and interrupted synchronization runs", () => {
  assert.equal(successfulRunStatus(false, null), "success");
  assert.equal(successfulRunStatus(false, "partial"), "partial");
  assert.equal(successfulRunStatus(true, "partial"), "blocked");
  assert.equal(historyTrigger("initial"), "initial");
  assert.equal(historyTrigger("automatic"), "automatic");
  assert.equal(historyTrigger("consultation"), "consultation");
  assert.equal(historyTrigger("unknown"), "manual");
  const start = new Date("2026-12-14T13:00:00.000Z");
  assert.equal(historyStatus("running", start, new Date("2026-12-14T13:10:00.000Z")), "running");
  assert.equal(historyStatus("running", start, new Date("2026-12-14T13:25:00.000Z")), "failed");
  assert.equal(historyStatus("success", start, new Date("2026-12-15T00:00:00.000Z")), "success");
});
