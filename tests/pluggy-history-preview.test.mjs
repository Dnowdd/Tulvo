import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "server-only": "",
  "next-intl/server": "export const getTranslations = async () => key => key;",
  "@/lib/prisma":
    "export const prisma = { pluggyLink: { findFirst: (...args) => globalThis.historyPreview.find(...args) } };",
  "@/lib/pluggy/client": `
    export class PluggyError extends Error {}
    export const pluggyItem = (...args) => globalThis.historyPreview.item(...args);
    export const pluggyTransactions = (...args) => globalThis.historyPreview.transactions(...args);
  `,
  "@/lib/pluggy/connection": `
    export const pluggyAllowedUser = async () => ({ id: "owner" });
    export const getPluggyConnection = (...args) => globalThis.historyPreview.authorize(...args);
    export const getPluggySources = (...args) => globalThis.historyPreview.sources(...args);
    export const pluggyFailure = async (_, fallback) => ({ ok: false, error: fallback });
    export const pluggyOff = async () => ({ ok: false, error: "off" });
  `,
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { previewPluggyHistory } from "./lib/actions/pluggy-history-preview.ts";
      export { pluggyHistoryDigest, pluggyHistoryRows } from "./lib/pluggy/history-preview.ts";
    `,
    resolveDir: fileURLToPath(new URL("../", import.meta.url)),
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  plugins: [
    {
      name: "pluggy-history-preview-stubs",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path }) =>
          Object.hasOwn(stubs, path) ? { path, namespace: "preview" } : null,
        );
        builder.onLoad({ filter: /.*/, namespace: "preview" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { previewPluggyHistory, pluggyHistoryDigest, pluggyHistoryRows } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const day = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
const range = { firstDay: day, lastDay: day };
const input = { id: "link", fromDay: day, toDay: day };
const bankLink = {
  id: input.id,
  userId: "owner",
  itemId: "item",
  providerAccountId: "provider-source",
  bankAccountId: "local-bank",
  creditCardId: null,
};
const cardLink = { ...bankLink, bankAccountId: null, creditCardId: "local-card" };

function bankTransaction(id, overrides) {
  return {
    id,
    description: "Payment",
    date: day,
    amount: 12.5,
    currencyCode: "BRL",
    type: "DEBIT",
    status: "POSTED",
    ...overrides,
  };
}

function fixture({
  link = bankLink,
  transactions = [],
  expectedItem = "item",
  itemStatus = "UPDATED",
  wrongProduct = false,
  linkChanged = false,
} = {}) {
  const requests = [];
  globalThis.historyPreview = {
    async find({ where, select }) {
      assert.equal(where.userId, "owner");
      assert.equal(where.id, "link");
      assert.deepEqual(where.OR, [
        { bankAccount: { is: { userId: "owner", archivedAt: null } } },
        { creditCard: { is: { userId: "owner", archivedAt: null } } },
      ]);
      requests.push("read-link");
      if (select.itemId) return link;
      assert.equal(where.itemId, link.itemId);
      assert.equal(where.providerAccountId, link.providerAccountId);
      assert.deepEqual(where.settings, { clientId: "client", itemIds: { has: link.itemId } });
      return linkChanged ? null : { id: link.id };
    },
    async authorize(userId) {
      assert.equal(userId, "owner");
      requests.push("authorize");
      return { apiKey: "api-key", clientId: "client", itemIds: [expectedItem] };
    },
    async item(apiKey, itemId) {
      assert.equal(apiKey, "api-key");
      assert.equal(itemId, link.itemId);
      requests.push("item");
      return { status: itemStatus };
    },
    async sources({ apiKey, itemIds }) {
      assert.equal(apiKey, "api-key");
      assert.deepEqual(itemIds, [link.itemId]);
      requests.push("sources");
      const bank = Boolean(link.bankAccountId) !== wrongProduct;
      return [
        {
          id: link.providerAccountId,
          itemId: link.itemId,
          currencyCode: "BRL",
          type: bank ? "BANK" : "CREDIT",
          subtype: bank ? "CHECKING_ACCOUNT" : "CREDIT_CARD",
        },
      ];
    },
    async transactions(...args) {
      assert.deepEqual(args, ["api-key", link.providerAccountId, day, day]);
      requests.push("transactions");
      return transactions;
    },
  };
  return requests;
}

test("previews an owned bank source without writes and binds rows beyond the visible limit", async () => {
  const transactions = Array.from({ length: 55 }, (_, i) => bankTransaction(`row-${i}`));
  const requests = fixture({ transactions });
  const result = await previewPluggyHistory(input);

  assert.equal(result.ok, true);
  assert.deepEqual(requests, ["read-link", "authorize", "item", "sources", "transactions", "read-link"]);
  assert.equal(result.data.kind, "bank");
  assert.equal(result.data.partial, false);
  assert.equal(result.data.rowCount, 55);
  assert.equal(result.data.rows.length, 50);
  assert.deepEqual(result.data.rows[0], { date: day, description: "Payment", amountCents: -1250 });
  assert.match(result.data.digest, /^[\w-]{43}$/);
  const changed = [...transactions.slice(0, -1), { ...transactions.at(-1), amount: 18 }];
  const digest = (list) => pluggyHistoryDigest(bankLink, range, pluggyHistoryRows(bankLink, list, range));
  assert.equal(result.data.digest, digest([...transactions].reverse()));
  assert.notEqual(digest(changed), result.data.digest);
  assert.notEqual(
    pluggyHistoryDigest(
      { ...bankLink, providerAccountId: "new-source" },
      range,
      pluggyHistoryRows(bankLink, transactions, range),
    ),
    result.data.digest,
  );
  assert.notEqual(
    digest([{ ...transactions[0], operationType: "PAGAMENTO_FATURA" }, ...transactions.slice(1)]),
    result.data.digest,
  );
});

test("previews posted card rows and signals stale provider data", async () => {
  fixture({
    link: cardLink,
    itemStatus: "OUTDATED",
    transactions: [
      bankTransaction("posted"),
      bankTransaction("pending", { status: "PENDING" }),
      bankTransaction("refund", { type: "CREDIT", operationType: "ESTORNO" }),
    ],
  });
  const result = await previewPluggyHistory(input);
  assert.equal(result.ok, true);
  assert.equal(result.data.kind, "card");
  assert.equal(result.data.partial, true);
  assert.equal(result.data.rowCount, 2);
  assert.deepEqual(
    result.data.rows.map(({ amountCents }) => amountCents),
    [1250, -1250],
  );
});

test("requires continued ownership, configured product and valid authorization to disclose rows", async () => {
  const missing = fixture({ link: null });
  assert.deepEqual(await previewPluggyHistory(input), { ok: false, error: "unavailable" });
  assert.deepEqual(missing, ["read-link"]);

  const unconfigured = fixture({ expectedItem: "other-item" });
  assert.deepEqual(await previewPluggyHistory(input), { ok: false, error: "unavailable" });
  assert.deepEqual(unconfigured, ["read-link", "authorize"]);

  const wrongSource = fixture({ wrongProduct: true });
  assert.deepEqual(await previewPluggyHistory(input), { ok: false, error: "unavailable" });
  assert.ok(!wrongSource.includes("transactions"));

  const expired = fixture({ itemStatus: "LOGIN_ERROR" });
  assert.deepEqual(await previewPluggyHistory(input), { ok: false, error: "reconnect" });
  assert.ok(!expired.includes("transactions"));

  fixture({ linkChanged: true, transactions: [bankTransaction("old-source")] });
  assert.deepEqual(await previewPluggyHistory(input), { ok: false, error: "reviewChanged" });
});
