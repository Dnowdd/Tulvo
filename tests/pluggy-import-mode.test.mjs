import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/import-mode.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const { resolvePluggyImportMode } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

test("links from before the migration retain their bank and card import policies", () => {
  const card = { importMode: null, bankAccountId: null, autoImportCard: false };
  assert.equal(resolvePluggyImportMode(card), "review");
  assert.equal(resolvePluggyImportMode({ ...card, autoImportCard: true }), "automatic");
  assert.equal(resolvePluggyImportMode({ ...card, bankAccountId: "bank" }), "automatic");
  assert.equal(resolvePluggyImportMode({ ...card, bankAccountId: "bank", importMode: "review" }), "review");
  assert.equal(resolvePluggyImportMode({ ...card, autoImportCard: true, importMode: "consult" }), "consult");
});
