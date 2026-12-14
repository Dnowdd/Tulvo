import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/statement-origin.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const { statementOriginDto } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const createdAt = new Date("2026-12-12T01:02:03Z");
const linkedAt = new Date("2026-12-13T15:16:17Z");
const row = { id: "local-transaction", importOrigin: null, createdAt };

test("keeps original Tulvo/CSV creation separate from later Pluggy links", () => {
  const bank = statementOriginDto("bank", { ...row, importOrigin: "csv" }, [
    { origin: "pluggy", linkedAt, matchReason: "automatic", externalId: "hidden-provider-id" },
    { origin: "csv", linkedAt: createdAt, matchReason: "created" },
  ]);
  assert.deepEqual(bank, {
    id: row.id,
    kind: "bank",
    origin: "csv",
    createdAt: createdAt.toISOString(),
    links: [
      { source: "pluggy", linkedAt: linkedAt.toISOString(), reason: "automatic" },
      { source: "csv", linkedAt: createdAt.toISOString(), reason: "created" },
    ],
  });
  const card = statementOriginDto("card", { ...row, importOrigin: "manual" }, [
    { origin: "pluggy", linkedAt, matchReason: "manual" },
  ]);
  assert.equal(card.origin, "manual");
  assert.equal(card.links[0].reason, "manual");
});

test("keeps legacy metadata unknown until there is unambiguous evidence about creation", () => {
  assert.equal(statementOriginDto("bank", row, []).origin, "unknown");
  assert.deepEqual(statementOriginDto("bank", row, [{ origin: null, linkedAt: null, matchReason: null }]).links, [
    { source: "unknown", linkedAt: null, reason: null },
  ]);
  const legacyCard = statementOriginDto("card", row, [{ origin: "pluggy", linkedAt: null, matchReason: null }]);
  assert.equal(legacyCard.origin, "unknown");
  assert.deepEqual(legacyCard.links, [{ source: "pluggy", linkedAt: null, reason: null }]);
  assert.equal(
    statementOriginDto("bank", row, [{ origin: "pluggy", linkedAt, matchReason: "transfer" }]).origin,
    "unknown",
  );
  assert.equal(
    statementOriginDto("card", row, [{ origin: "pluggy", linkedAt, matchReason: "created" }]).origin,
    "pluggy",
  );
  assert.equal(
    statementOriginDto("bank", row, [
      { origin: "pluggy", linkedAt, matchReason: "created" },
      { origin: "csv", linkedAt, matchReason: "created" },
    ]).origin,
    "unknown",
  );
});
