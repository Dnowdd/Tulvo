import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/sync-status.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const { pluggySyncIssue, readPluggySyncStatus } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

test("distinguishes provider status from a successful Tulvo fetch", () => {
  assert.equal(pluggySyncIssue({ status: "WAITING_USER_ACTION" }), "reconnect");
  assert.equal(pluggySyncIssue({ status: "LOGIN_ERROR" }), "reconnect");
  assert.equal(pluggySyncIssue({ status: "UPDATED", executionStatus: "PARTIAL_SUCCESS" }), "partial");
  assert.equal(pluggySyncIssue({ status: "OUTDATED" }), "outdated");
  assert.equal(pluggySyncIssue({ status: "UPDATING" }), "updating");
  assert.equal(pluggySyncIssue(null), "unavailable");
  assert.equal(pluggySyncIssue({ status: "UPDATED", executionStatus: "SUCCESS" }), null);
});

test("explicit consent problems block fetching even when the generic provider status says updated", () => {
  assert.equal(pluggySyncIssue({ status: "UPDATED", executionStatus: "USER_AUTHORIZATION_EXPIRED" }), "reconnect");
  assert.equal(pluggySyncIssue({ status: "UPDATED", executionStatus: "USER_AUTHORIZATION_REVOKED" }), "reconnect");
  const expiry = "2026-12-14T03:00:00Z";
  const item = { status: "UPDATED", consentExpiresAt: expiry };
  assert.equal(pluggySyncIssue(item, new Date("2026-12-14T02:59:59Z")), null);
  assert.equal(pluggySyncIssue(item, new Date(expiry)), "reconnect");
});

test("retains old fetch summaries without inventing duplicate counts", () => {
  assert.deepEqual(readPluggySyncStatus({ added: 3, review: 1 }), {
    summary: { added: 3, review: 1 },
    issue: null,
    observedProviderUpdatedAt: null,
  });
  const stamp = "2026-12-12T01:00:00.000Z";
  assert.deepEqual(
    readPluggySyncStatus({
      added: 3,
      review: 1,
      alreadyPresent: 2,
      issue: "reconnect",
      observedProviderUpdatedAt: stamp,
    }),
    {
      summary: { added: 3, review: 1, alreadyPresent: 2 },
      issue: "reconnect",
      observedProviderUpdatedAt: stamp,
    },
  );
  assert.deepEqual(readPluggySyncStatus({ issue: "reconnect" }), {
    summary: null,
    issue: "reconnect",
    observedProviderUpdatedAt: null,
  });
  const partial = readPluggySyncStatus({ issue: "partial", observedProviderUpdatedAt: stamp, windowAnchorAt: null });
  assert.equal(partial.observedProviderUpdatedAt, stamp);
  assert.equal(partial.windowAnchorAt, null);
  assert.equal(readPluggySyncStatus({ observedProviderUpdatedAt: stamp }).windowAnchorAt, undefined);
});

test("the bank balance snapshot remains separate from the transaction sync lifecycle", () => {
  const bankBalance = {
    availableCents: 0,
    accountingCents: 1200,
    updatedAt: "2025-12-12T01:00:00.000Z",
  };
  const result = readPluggySyncStatus({
    issue: "partial",
    windowAnchorAt: null,
    bankBalance,
    observedProviderUpdatedAt: "2025-12-12T03:00:00.000Z",
  });
  assert.deepEqual(result.bankBalance, bankBalance);
  assert.notEqual(result.bankBalance.updatedAt, result.observedProviderUpdatedAt);
  assert.equal(result.summary, null);
  assert.equal(readPluggySyncStatus({ bankBalance: { availableCents: "0" } }).bankBalance, undefined);
});
