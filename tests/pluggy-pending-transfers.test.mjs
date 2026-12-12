import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/pending-transfers.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const { findPendingBankTransfers } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const owner = "Ana da Silva";
const debit = {
  externalId: "out",
  accountId: "santander",
  linkId: "first",
  date: "2026-12-11",
  amountCents: -12550,
  description: "Pix enviado",
  detail: owner,
};
const credit = {
  externalId: "in",
  accountId: "nubank",
  linkId: "second",
  date: debit.date,
  amountCents: 12550,
  description: "Transferência recebida",
  detail: owner,
};

test("matches both sides of a single pending transfer in either direction", () => {
  assert.equal(findPendingBankTransfers(debit.accountId, [debit, credit], owner).get(debit.externalId), credit);
  assert.equal(findPendingBankTransfers(credit.accountId, [debit, credit], owner).get(credit.externalId), debit);
});

test("leaves ambiguous amounts, a different day or a third-party credit out", () => {
  assert.equal(
    findPendingBankTransfers(debit.accountId, [debit, credit, { ...credit, externalId: "second-credit" }], owner).size,
    0,
  );
  assert.equal(findPendingBankTransfers(debit.accountId, [debit, { ...credit, date: "2026-12-12" }], owner).size, 0);
  assert.equal(findPendingBankTransfers(debit.accountId, [debit, { ...credit, detail: "Pedro Alves" }], owner).size, 0);
});
