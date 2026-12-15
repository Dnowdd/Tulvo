import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  stdin: {
    contents: `
      export { normalizePluggyInvoiceRows, pluggyInvoiceCache, readPluggyInvoiceEvidence } from "./lib/pluggy/invoice-evidence";
      export { cardSourceVersion } from "./lib/pluggy/card-source-version";
      export { cardReviewRows } from "./lib/pluggy/sync-review";
      export { reconcilePluggyInvoice } from "./lib/pluggy/invoice-reconciliation";
    `,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
  },
  bundle: true,
  platform: "node",
  write: false,
  format: "esm",
});

const {
  normalizePluggyInvoiceRows,
  pluggyInvoiceCache,
  readPluggyInvoiceEvidence,
  cardSourceVersion,
  cardReviewRows,
  reconcilePluggyInvoice,
} = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const scope = { itemId: "item", providerAccountId: "source" };
const bill = {
  id: "bill",
  dueDate: "2026-12-21",
  closingDate: "2026-12-14",
  totalCents: 1_000,
  minimumPaymentCents: null,
  charges: null,
  payments: null,
};

function raw(id, overrides = {}) {
  return {
    id,
    accountId: scope.providerAccountId,
    type: "DEBIT",
    status: "POSTED",
    amount: 10,
    currencyCode: "BRL",
    date: "2026-12-13",
    description: "Example purchase",
    creditCardMetadata: { billId: bill.id },
    ...overrides,
  };
}

test("recognizes only typed adjustments, uses signed cents and retains the canonical card review stamp", () => {
  const refund = raw("refund", { operationType: "ESTORNO", type: "CREDIT" });
  const fee = raw("fee", { operationType: "TARIFA" });
  const recovered = raw("fallback", { type: "CREDIT", description: "Devolução de Loja Exemplo" });
  const cashback = raw("cashback", { type: "CREDIT", operationType: "CASHBACK", description: "Reembolso de cashback" });
  const foreign = raw("foreign", { type: "CREDIT", operationType: "ESTORNO", currencyCode: "USD" });
  const feeMetadata = raw("fee-meta", { creditCardMetadata: { billId: bill.id, feeType: "ANUIDADE" } });
  const adjustments = [refund, fee, recovered, cashback, foreign, feeMetadata];
  const data = normalizePluggyInvoiceRows(adjustments, scope.providerAccountId, [bill]);
  const find = (id) => data.rows.find(({ sourcePluggyId }) => sourcePluggyId === id);
  assert.equal(find("refund").amountCents, -1_000);
  assert.equal(find("refund").adjustmentKind, "refund");
  assert.equal(find("fee").amountCents, 1_000);
  assert.equal(find("fee-meta").adjustmentKind, "fee");
  assert.equal(find("fallback").adjustmentKind, "refund");
  assert.equal(find("cashback").adjustmentKind, undefined);
  assert.equal(find("foreign").sourceVersion, undefined);
  for (const line of [refund, fee, recovered, feeMetadata]) {
    assert.equal(find(line.id).sourceVersion, cardSourceVersion(cardReviewRows([line], line.date, line.date)[0]));
  }
  const evidence = { collectedAt: "2026-12-14T12:00:00Z", complete: true, bills: [bill], rows: data.rows };
  assert.deepEqual(readPluggyInvoiceEvidence(pluggyInvoiceCache(scope, evidence), scope).rows, data.rows);
});

test("a linked negative adjustment reconciles against the signed local amount", () => {
  const refund = raw("refund", { operationType: "ESTORNO", type: "CREDIT" });
  const data = normalizePluggyInvoiceRows([refund], scope.providerAccountId, [bill]);
  const billOption = { id: bill.id, dueDay: bill.dueDate, closingDay: bill.closingDate, totalCents: bill.totalCents };
  const comparison = reconcilePluggyInvoice({
    bill: billOption,
    bills: [billOption],
    evidence: { collectedAt: "2026-12-14T12:00:00Z", complete: true, bills: [bill], rows: data.rows },
    identities: [
      {
        externalId: "pluggy:refund",
        sourcePluggyId: "refund",
        cardExpenseId: "credit",
        matchReason: "created",
        local: { id: "credit", day: refund.date, amountCents: -900, description: "Partial refund" },
      },
    ],
    local: [],
  });
  assert.equal(comparison.lines[0].status, "differentAmount");
  assert.equal(comparison.lines[0].adjustmentKind, "refund");
  assert.equal(comparison.lines[0].differenceCents, -100);
  assert.equal(comparison.linkedLocalCents, -900);
});
