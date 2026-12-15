import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/card-origin.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const { pluggyReportedCardLast4, readPluggyCardLast4 } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

test("extracts only the last four characters from recognized numeral and mask forms", () => {
  for (const input of ["0123", " **** 0123 ", "••••-0123", "542418XXXXXX0123", "4111 1111 1111 0123"]) {
    assert.equal(pluggyReportedCardLast4(input), "0123", input);
  }
});

test("rejects ambiguous masks, incidental digits and unnormalized stored card numbers", () => {
  for (const input of [
    1234,
    "1234 Club",
    "Card 1234",
    "foo*1234",
    "1234****",
    "１２３４",
    "12 34",
    "****-12-34",
    "8765432100123 4",
    "**** 1234\n",
    "12--***-1234",
    "123456789*1234",
    "1234567890",
    "",
    null,
  ]) {
    assert.equal(pluggyReportedCardLast4(input), null, String(input));
  }
  assert.equal(readPluggyCardLast4("0123"), "0123");
  assert.equal(readPluggyCardLast4("••••0123"), null);
  assert.equal(readPluggyCardLast4("4111111111110123"), null);
});
