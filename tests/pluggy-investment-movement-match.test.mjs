import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/investment-movement-match.ts", import.meta.url))],
  bundle: true,
  platform: "node",
  write: false,
  format: "esm",
});
const {
  investmentMovementCandidates,
  investmentMovementVersion,
  investmentMovementsCache,
  investmentMovementSignedCash,
  readInvestmentMovements,
} = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const scope = { clientId: "owner-client", itemId: "bank", investmentId: "bank:asset" };
const movement = {
  id: "mov",
  kind: "contribution",
  day: "2026-12-11",
  description: "Aplicação",
  grossCents: 1_010,
  cashCents: 1_000,
  cashSource: "net",
};

const candidate = (id, day, amountCents, data) => ({ id, day, amountCents, accountId: "cash-account", ...data });

test("only matches exact signed settled cash near the settlement date, keeping transfer and cofrinho entries out", () => {
  const entries = [
    candidate("eligible", movement.day, -1_000),
    candidate("previous", "2026-12-08", -1_000),
    candidate("farAway", "2026-12-07", -1_000),
    candidate("wrongSign", movement.day, 1_000),
    candidate("gross", movement.day, -1_010),
    candidate("cofrinho", movement.day, -1_000, { hasCofrinho: true }),
    candidate("ownTransfer", movement.day, -1_000, { hasTransferGroup: true }),
  ];
  assert.deepEqual(
    investmentMovementCandidates(movement, entries).map(({ id }) => id),
    ["eligible", "previous"],
  );
  assert.equal(investmentMovementSignedCash({ ...movement, kind: "maturity" }), 1_000);
  assert.equal(investmentMovementSignedCash({ ...movement, cashCents: null, cashSource: null }), null);
  assert.equal(investmentMovementSignedCash({ ...movement, cashSource: "grossNoFees" }), null);
});

test("rejects invalid or conflicted bank evidence and detects a stale reconciliation request", () => {
  const cache = investmentMovementsCache(scope, {
    checkedAt: "2026-12-12T17:00:00Z",
    partial: false,
    movements: [
      movement,
      { ...movement, cashCents: 999 },
      { ...movement, id: "fake", cashSource: null },
      { ...movement, id: "new", grossCents: 1_000, cashSource: "grossNoFees" },
    ],
  });
  assert.equal(readInvestmentMovements(cache, { ...scope, itemId: "other-bank" }), null);
  const read = readInvestmentMovements(cache, scope);
  assert.equal(read.partial, true);
  assert.deepEqual(
    read.movements.map(({ id }) => id),
    ["new"],
  );
  const original = investmentMovementVersion(scope, movement);
  assert.notEqual(original, investmentMovementVersion(scope, { ...movement, cashCents: 999 }));
  assert.notEqual(original, investmentMovementVersion({ ...scope, clientId: "renewed-client" }, movement));
});
