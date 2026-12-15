import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/loans.ts", import.meta.url))],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "loan-provider-mocks",
      setup(builder) {
        builder.onResolve({ filter: /^(?:server-only|\.\/client)$/ }, ({ path }) => ({
          path,
          namespace: "loan-provider-test",
        }));
        builder.onLoad({ filter: /.*/, namespace: "loan-provider-test" }, ({ path }) => ({
          contents:
            path === "server-only" ? "" : "export const pluggyGet = (...args) => globalThis.testPluggyLoans(...args);",
        }));
      },
    },
  ],
});
const { fetchPluggyLoans, readPluggyLoan } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const itemId = "5e9f8f8f-f8f8-4f8f-8f8f-8f8f8f8f8f8f";
const otherItemId = "5e9f8f8f-f8f8-4f8f-8f8f-8f8f8f8f8f8e";
const baseLoan = {
  id: "05c693bf-c196-47ea-a28c-8251d6bb8a06",
  itemId,
  productName: "Crédito pessoal",
  kind: "LOAN",
};
const anotherLoan = { ...baseLoan, id: "05c693bf-c196-47ea-a28c-8251d6bb8a07" };

function page(results, total = results.length, number = 1, totalPages = 1) {
  return { results, total, page: number, totalPages };
}

function mock(...responses) {
  const requests = [];
  globalThis.testPluggyLoans = (path, apiKey, signal) => {
    assert.equal(apiKey, "api");
    assert.ok(signal instanceof AbortSignal);
    assert.ok(responses.length > 0);
    requests.push(new URL(path, "https://example.test"));
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return response;
  };
  return requests;
}

test("normalizes independently supplied dates, balances, installments and BRL payments", async () => {
  const requests = mock(
    page([
      {
        ...baseLoan,
        contractNumber: "PRIVATE-CONTRACT",
        ipocCode: "PRIVATE-IPOC",
        cnpjConsignee: "55.555.555/0001-55",
        currencyCode: "BRL",
        contractAmount: 1600.01,
        installmentPeriodicity: "MONTHLY",
        firstInstallmentDueDate: "2023-03-10T00:00:00",
        dueDate: "2024-03-10T00:00:00.000Z",
        installments: {
          typeNumberOfInstallments: "MES",
          totalNumberOfInstallments: 12,
          paidInstallments: 5,
          pastDueInstallments: 0,
          balloonPayments: [
            { dueDate: "2023-09-10T00:00:00", amount: { value: 100.04, currencyCode: "BRL" } },
            { dueDate: "2023-10-10", amount: { value: 100.04 } },
          ],
        },
        payments: {
          contractOutstandingBalance: 1050.52,
          releases: [
            {
              paidDate: "2023-08-10T00:00:00-03:00",
              paidAmount: 99.45,
              currencyCode: "BRL",
              installmentId: "PRIVATE-INSTALLMENT",
            },
            { paidDate: "2023-06-10", paidAmount: 2, currencyCode: "USD" },
            { paidDate: "2023-06-10", paidAmount: 2 },
            { paidDate: "2023-06-10", paidAmount: -2, currencyCode: "BRL" },
            { paidDate: "9999-06-10", paidAmount: 2, currencyCode: "BRL" },
          ],
        },
      },
    ]),
  );
  const expected = {
    id: `${itemId}:${baseLoan.id}`,
    itemId,
    kind: "LOAN",
    name: "Crédito pessoal",
    contractAmountCents: 160001,
    outstandingCents: 105052,
    firstDueDay: "2023-03-10",
    finalDueDay: "2024-03-10",
    installments: { total: 12, paid: 5, due: null, pastDue: 0 },
    irregularPayments: [{ dueDay: "2023-09-10", amountCents: 10004 }],
    payments: [{ paidDay: "2023-08-10", paidCents: 9945 }],
  };
  assert.deepEqual(await fetchPluggyLoans("api", itemId), { loans: [expected], partial: false });
  assert.equal(requests[0].pathname, "/loans");
  assert.deepEqual([...requests[0].searchParams], [["itemId", itemId]]);
  assert.deepEqual(readPluggyLoan({ ...expected, contractNumber: "PRIVATE-CONTRACT" }, itemId), expected);
  assert.equal(readPluggyLoan(expected, otherItemId), null);
});

test("never infers balance or payment, nor treats a mismatched term as installment count", async () => {
  mock(
    page([
      {
        ...baseLoan,
        productName: "Crédito private-contract",
        contractNumber: "PRIVATE-CONTRACT",
        contractAmount: 1200,
        firstInstallmentDueDate: "2023-02-29",
        dueDate: "2024-02-29",
        installmentPeriodicity: "MONTHLY",
        installments: { typeNumberOfInstallments: "YEAR", totalNumberOfInstallments: 2, dueInstallments: 4 },
        payments: { contractOutstandingBalance: 200, releases: [{ paidDate: "2023-07-10", paidAmount: 200 }] },
      },
      { ...anotherLoan, currencyCode: "BRL", payments: { contractOutstandingBalance: 0 } },
    ]),
  );
  const { loans } = await fetchPluggyLoans("api", itemId);
  assert.equal(loans[0].name, "LOAN");
  assert.equal(loans[0].contractAmountCents, null);
  assert.equal(loans[0].outstandingCents, null);
  assert.equal(loans[0].firstDueDay, null);
  assert.equal(loans[0].finalDueDay, "2024-02-29");
  assert.deepEqual(loans[0].installments, { total: null, paid: null, due: 4, pastDue: null });
  assert.deepEqual(loans[0].payments, []);
  assert.equal(loans[1].outstandingCents, 0);
  assert.equal(loans[1].contractAmountCents, null);
  assert.deepEqual(loans[1].payments, []);
});

test("keeps safe pages and excludes conflicts and foreign loans", async () => {
  const requests = mock(
    page([baseLoan, anotherLoan], 4, 1, 2),
    page(
      [
        { ...baseLoan, productName: "Crédito consignado" },
        anotherLoan,
        { ...baseLoan, id: "05c693bf-c196-47ea-a28c-8251d6bb8a08", itemId: otherItemId },
        { ...baseLoan, id: "PRIVATE-CONTRACT" },
      ],
      4,
      2,
      2,
    ),
  );
  const { loans, partial } = await fetchPluggyLoans("api", itemId);
  assert.equal(partial, true);
  assert.deepEqual(
    loans.map(({ id }) => id),
    [`${itemId}:${anotherLoan.id}`],
  );
  assert.equal(requests[1].searchParams.get("page"), "2");
  assert.equal(requests[1].searchParams.get("itemId"), itemId);
});

test("returns partial on a later error or ignored page parameter, fails on the initial error, and accepts empty results", async () => {
  mock(page([baseLoan], 2, 1, 2), new Error("request failed"));
  assert.equal((await fetchPluggyLoans("api", itemId)).partial, true);

  mock(page([baseLoan], 2, 1, 2), page([baseLoan], 2, 1, 2));
  const repeated = await fetchPluggyLoans("api", itemId);
  assert.equal(repeated.partial, true);
  assert.equal(repeated.loans.length, 1);

  mock(new Error("request failed"));
  await assert.rejects(fetchPluggyLoans("api", itemId), /request failed/);

  mock(page([], 0, 1, 0));
  assert.deepEqual(await fetchPluggyLoans("api", itemId), { loans: [], partial: false });
});

test("stops before the ninth page and reports bounded history as partial", async () => {
  const results = Array.from({ length: 9 }, (_, index) =>
    page([{ ...baseLoan, id: `05c693bf-c196-47ea-a28c-8251d6bb8a0${index}` }], 9, index + 1, 9),
  );
  const requests = mock(...results);
  const bounded = await fetchPluggyLoans("api", itemId);
  assert.equal(bounded.partial, true);
  assert.equal(bounded.loans.length, 8);
  assert.equal(requests.length, 8);

  const release = { paidDate: "2023-08-10", paidAmount: 25, currencyCode: "BRL" };
  mock(page([{ ...baseLoan, payments: { releases: Array.from({ length: 361 }, () => release) } }]));
  const history = await fetchPluggyLoans("api", itemId);
  assert.equal(history.partial, true);
  assert.equal(history.loans[0].payments.length, 360);
});
