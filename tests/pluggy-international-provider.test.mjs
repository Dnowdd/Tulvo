import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/international.ts", import.meta.url))],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "mock-pluggy",
      setup(builder) {
        builder.onResolve({ filter: /^(?:server-only|\.\/client)$/ }, ({ path }) => ({
          path,
          namespace: "mock-pluggy",
        }));
        builder.onLoad({ filter: /.*/, namespace: "mock-pluggy" }, ({ path }) => ({
          contents:
            path === "server-only"
              ? ""
              : "export const pluggyGet = (...args) => globalThis.mockInternational(...args);",
        }));
      },
    },
  ],
});
const { fetchInternationalAccounts, readInternationalAccount } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);
const itemId = "5e9f8f8f-f8f8-4f8f-8f8f-8f8f8f8f8f8f";
const otherItem = "5e9f8f8f-f8f8-4f8f-8f8f-8f8f8f8f8f80";
const accountId = "05c693bf-c196-47ea-a28c-8251d6bb8a06";
const foreignId = "05c693bf-c196-47ea-a28c-8251d6bb8a00";
const from = "2024-11-01";
const rowId = (suffix) => `cec693bf-c196-47ea-a28c-8251d6bb8a0${suffix}`;
const account = {
  id: accountId,
  itemId,
  type: "BANK",
  name: "Global Account 123/456-7",
  currencyCode: "USD",
  balance: -101.27,
  number: "123/456-7",
  owner: "Private Customer",
};
const transaction = {
  id: rowId(1),
  accountId,
  itemId,
  description: "Purchase Cafe 129933",
  currencyCode: "BRL",
  amount: -20,
  amountInAccountCurrency: -4,
  date: "2024-11-15T00:00:00.000Z",
  status: "POSTED",
};

function accountPage(results, page = 1, total = results.length, totalPages = 1) {
  return { results, page, total, totalPages };
}
function mock(...pages) {
  const requests = [];
  globalThis.mockInternational = (path, key, signal) => {
    assert.equal(key, "api");
    assert.ok(signal instanceof AbortSignal);
    requests.push(new URL(path, "https://example.test"));
    assert.ok(pages.length, path);
    const result = pages.shift();
    if (result instanceof Error) throw result;
    return result;
  };
  return requests;
}

test("keeps documented signed amounts and computes only an observed conversion rate", async () => {
  mock(
    accountPage([
      account,
      { ...account, id: foreignId, currencyCode: "BRL" },
      { ...account, id: rowId(9), type: "CREDIT" },
    ]),
    {
      next: null,
      results: [
        transaction,
        { ...transaction, id: rowId(2), currencyCode: "EUR", amount: 4, amountInAccountCurrency: 5 },
        { ...transaction, id: rowId(3), currencyCode: "USD", amount: 3, amountInAccountCurrency: null },
        {
          ...transaction,
          id: rowId(4),
          currencyCode: "EUR",
          amount: 2,
          amountInAccountCurrency: null,
          description: "Pix recebido de Private Customer",
        },
        { ...transaction, id: rowId(5), currencyCode: "USD", amount: -3, amountInAccountCurrency: -3 },
        { ...transaction, id: rowId(6), status: "PENDING" },
      ],
    },
  );
  const result = await fetchInternationalAccounts("api", itemId, from);
  assert.equal(result.partial, false);
  assert.equal(result.accounts.length, 1);
  const [selected] = result.accounts;
  assert.equal(selected.id, `${itemId}:${accountId}`);
  assert.equal(selected.balance, -101.27);
  assert.equal(selected.name, "Global Account");
  assert.deepEqual(
    selected.transactions.map(({ originalAmount, accountAmount, brlAmount, effectiveRate }) => [
      originalAmount,
      accountAmount,
      brlAmount,
      effectiveRate,
    ]),
    [
      [-20, -4, -20, 5],
      [4, 5, null, 1.25],
      [3, null, null, null],
      [2, null, null, null],
      [-3, -3, null, null],
    ],
  );
  assert.equal(selected.transactions[0].description, "Purchase Cafe");
  assert.match(selected.transactions[3].description, /^(Transfer|Pix)$/);
  assert.doesNotMatch(JSON.stringify(selected), /Private Customer|123\/456|129933/);
  assert.deepEqual(readInternationalAccount(selected, itemId), selected);
  assert.equal(readInternationalAccount(selected, otherItem), null);
});

test("pins scope and dates while following the cursor and excludes conflicting duplicates", async () => {
  const requests = mock(
    accountPage([account]),
    {
      next: `?accountId=${accountId}&after=first%3D%3D`,
      results: [transaction, { ...transaction, id: rowId(2) }],
    },
    {
      next: null,
      results: [
        transaction,
        { ...transaction, id: rowId(2), amount: -30 },
        { ...transaction, id: rowId(3), accountId: foreignId },
        { ...transaction, id: rowId(4), currencyCode: "ZZZ" },
      ],
    },
  );
  const result = await fetchInternationalAccounts("api", itemId, from);
  assert.equal(result.partial, true);
  assert.equal(result.accounts[0].transactionsPartial, true);
  assert.deepEqual(
    result.accounts[0].transactions.map(({ id }) => id),
    [transaction.id],
  );
  assert.equal(requests[0].searchParams.get("itemId"), itemId);
  assert.equal(requests[2].pathname, "/v2/transactions");
  assert.equal(requests[2].searchParams.get("accountId"), accountId);
  assert.equal(requests[2].searchParams.get("dateFrom"), from);
  assert.equal(requests[2].searchParams.get("dateTo"), requests[1].searchParams.get("dateTo"));
  assert.equal(requests[2].searchParams.get("after"), "first==");
});

test("keeps the foreign balance through a history failure and rejects cursor scope changes", async () => {
  for (const fail of [
    new Error("Service unavailable"),
    { results: [], next: `?accountId=${foreignId}&after=opaque` },
    { results: [], next: `?accountId=${accountId}&after=opaque&dateFrom=2024-01-01` },
  ]) {
    const requests = mock(accountPage([account]), fail);
    const { accounts, partial } = await fetchInternationalAccounts("api", itemId, from);
    assert.equal(partial, true);
    assert.equal(accounts[0].balance, account.balance);
    assert.equal(accounts[0].transactionsPartial, true);
    assert.deepEqual(accounts[0].transactions, []);
    assert.equal(requests.length, 2);
  }
});

test("recomputes derived fields in cached transactions and ignores unsupported or foreign accounts", async () => {
  const requests = mock(
    accountPage([{ ...account, id: foreignId, itemId: otherItem }], 1, 2, 2),
    accountPage([account], 2, 2, 2),
    { results: [transaction], next: null },
  );
  const result = await fetchInternationalAccounts("api", itemId, from);
  assert.equal(requests[1].searchParams.get("page"), "2");
  assert.equal(requests[2].searchParams.get("accountId"), accountId);
  assert.equal(result.partial, true);
  const [selected] = result.accounts;
  const cached = readInternationalAccount(
    {
      ...selected,
      transactions: [{ ...selected.transactions[0], effectiveRate: 999, brlAmount: 999 }],
    },
    itemId,
  );
  assert.equal(cached.transactions[0].effectiveRate, 5);
  assert.equal(cached.transactions[0].brlAmount, -20);
  assert.equal(readInternationalAccount({ ...selected, currency: "BRL" }, itemId), null);
});

test("stops cursor loops and rejects non-civil date boundaries", async () => {
  const next = `?accountId=${accountId}&after=repeated`;
  const requests = mock(accountPage([account]), { results: [transaction], next }, { results: [transaction], next });
  const { accounts, partial } = await fetchInternationalAccounts("api", itemId, from);
  assert.equal(partial, true);
  assert.equal(requests.length, 3);
  assert.equal(accounts[0].transactions.length, 1);

  const unused = mock();
  await assert.rejects(fetchInternationalAccounts("api", itemId, "2024-02-30"), /Invalid Pluggy international query/);
  assert.deepEqual(unused, []);
});
