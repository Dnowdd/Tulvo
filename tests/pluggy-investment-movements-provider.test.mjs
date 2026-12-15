import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/investment-movements.ts", import.meta.url))],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "movement-provider-mocks",
      setup(builder) {
        builder.onResolve({ filter: /^(?:server-only|\.\/client)$/ }, ({ path }) => ({
          path,
          namespace: "movement-provider-test",
        }));
        builder.onLoad({ filter: /.*/, namespace: "movement-provider-test" }, ({ path }) => ({
          contents:
            path === "server-only"
              ? ""
              : "export const pluggyGet = (...args) => globalThis.testInvestmentMovements(...args);",
        }));
      },
    },
  ],
});
const { fetchPluggyInvestmentMovements } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const investmentId = "asset-1";
const fromDay = "2024-05-01";
const row = {
  id: "movement",
  investmentId,
  date: "2024-05-10T00:00:00.000Z",
  amount: 120.3,
  type: "BUY",
};

function mock(...pages) {
  const requests = [];
  globalThis.testInvestmentMovements = (path) => {
    assert.ok(pages.length > 0);
    requests.push(new URL(path, "https://example.test"));
    return pages.shift();
  };
  return requests;
}

test("uses documented directions, explicit maturity and settlement day, without inventing net cash", async () => {
  mock({
    next: null,
    results: [
      { ...row, movementType: "CREDIT", netAmount: -121.1, tradeDate: "2024-05-13T03:00:00.000Z" },
      {
        ...row,
        id: "redemption",
        type: "SELL",
        description: "Resgate antecipado antes do vencimento",
        movementType: "DEBIT",
      },
      {
        ...row,
        id: "maturity",
        type: "SELL",
        description: "Resgate no vencimento do CDB",
        movementType: "DEBIT",
        netAmount: 119,
      },
      { ...row, id: "income", type: "INTEREST", netAmount: 5 },
      { ...row, id: "amortized", type: "AMORTIZATION", netAmount: 8 },
      { ...row, id: "tax", type: "TAX" },
      { ...row, id: "transfer", type: "TRANSFER" },
    ],
  });
  const result = await fetchPluggyInvestmentMovements("api", investmentId, fromDay);
  assert.equal(result.partial, false);
  assert.deepEqual(
    result.movements.map(({ id, day, kind, cashCents, cashSource }) => [id, day, kind, cashCents, cashSource]),
    [
      ["movement", "2024-05-13", "contribution", 12110, "net"],
      ["amortized", "2024-05-10", "redemption", 800, "net"],
      ["income", "2024-05-10", "income", 500, "net"],
      ["maturity", "2024-05-10", "maturity", 11900, "net"],
      ["redemption", "2024-05-10", "redemption", null, null],
    ],
  );
});

test("uses gross only when the provider explicitly reports every paid fee at zero", async () => {
  const expenses = Object.fromEntries(
    [
      "serviceTax",
      "brokerageFee",
      "incomeTax",
      "other",
      "tradingAssetsNoticeFee",
      "maintenanceFee",
      "settlementFee",
      "clearingFee",
      "stockExchangeFee",
      "custodyFee",
      "operatingFee",
      "iof",
    ].map((name) => [name, 0]),
  );
  mock({
    next: null,
    results: [
      { ...row, id: "every", expenses: { ...expenses, iofProvision: 3.2 } },
      { ...row, id: "empty", expenses: {} },
      { ...row, id: "one-charge", expenses: { ...expenses, settlementFee: 1 } },
      { ...row, id: "invalid-net", expenses, netAmount: 0 },
    ],
  });
  const { movements } = await fetchPluggyInvestmentMovements("api", investmentId, fromDay);
  assert.equal(movements.find(({ id }) => id === "every").cashSource, "grossNoFees");
  assert.equal(movements.find(({ id }) => id === "every").cashCents, 12030);
  assert.ok(
    movements
      .filter(({ id }) => id !== "every")
      .every(({ cashCents, cashSource }) => cashCents === null && cashSource === null),
  );
});

test("does not trust foreign, duplicate or widened cursor queries", async () => {
  const requests = mock(
    { next: "?dateFrom=2024-05-01&after=first%3D", results: [row] },
    { next: null, results: [row, { ...row, id: "foreign", investmentId: "other" }, { ...row, amount: 200 }] },
  );
  const result = await fetchPluggyInvestmentMovements("api", investmentId, fromDay);
  assert.deepEqual(result, { movements: [], partial: true });
  assert.equal(requests[1].pathname, "/v2/investments/asset-1/transactions");
  assert.equal(requests[1].searchParams.get("dateFrom"), fromDay);
  assert.equal(requests[1].searchParams.get("after"), "first=");

  mock({ next: "?dateFrom=2020-01-01&after=start", results: [row] });
  await assert.rejects(fetchPluggyInvestmentMovements("api", investmentId, fromDay), /cursor/);
});
