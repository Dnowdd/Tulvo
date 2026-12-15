import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "server-only": "",
  "next/cache": "export const revalidatePath = () => undefined;",
  "next-intl/server": "export const getTranslations = async () => key => key;",
  "@/lib/prisma": "export const prisma = new Proxy({}, { get: (_, key) => globalThis.adjustmentDb[key] });",
  "@/lib/pluggy/connection": 'export const pluggyAllowedUser = async () => ({ id: "owner" });',
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { loadPluggyCardAdjustment, approvePluggyCardAdjustment } from "./lib/actions/pluggy-card-adjustments";
      export { pluggyInvoiceCache } from "./lib/pluggy/invoice-evidence";
    `,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "adjustment-test-stubs",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path }) =>
          Object.hasOwn(stubs, path) ? { path, namespace: "adjustment-test" } : null,
        );
        builder.onLoad({ filter: /.*/, namespace: "adjustment-test" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});

const { loadPluggyCardAdjustment, approvePluggyCardAdjustment, pluggyInvoiceCache } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const externalId = "provider:refund";
const request = { cardId: "card", billId: "bill", externalId };
const original = { id: "purchase", amount: decimal(100), description: "Loja exemplo", date: new Date("2026-12-10") };

function decimal(value) {
  return { times: (factor) => ({ toNumber: () => Math.round(value * factor) }) };
}

function fixture({
  existingRefund = 0,
  originalId = original.id,
  queueChanged = false,
  fee = false,
  feePresent = false,
} = {}) {
  const expenses = [];
  const identities = [];
  const reviewUpdates = [];
  const fields = {
    billId: "bill",
    externalId,
    sourcePluggyId: "provider-source",
    date: "2026-12-12",
    billPostDate: null,
    description: fee ? "Tarifa" : "Estorno loja exemplo",
    amountCents: fee ? 4_000 : -4_000,
    kind: "adjustment",
    adjustmentKind: fee ? "fee" : "refund",
    sourceVersion: "a".repeat(43),
  };
  const link = {
    id: "link",
    itemId: "item",
    providerAccountId: "source",
    settings: { itemIds: ["item"] },
    pendingReview: {
      kind: "card",
      initialReviewed: "2026-12-01",
      rows: [
        {
          externalId,
          sourcePluggyId: fields.sourcePluggyId,
          sourceVersion: queueChanged ? "b".repeat(43) : fields.sourceVersion,
          description: fields.description,
          date: fields.date,
          amountCents: 4_000,
          ...(fee ? {} : { issue: "refund" }),
        },
        { externalId: "other", date: "2026-12-12", description: "Other", amountCents: 500 },
      ],
    },
  };
  link.billReconciliationSnapshot = pluggyInvoiceCache(link, {
    collectedAt: new Date().toISOString(),
    complete: true,
    bills: [
      {
        id: "bill",
        dueDate: "2026-12-20",
        closingDate: null,
        totalCents: 5_000,
        minimumPaymentCents: null,
        payments: null,
        charges: null,
      },
    ],
    rows: [fields],
  });
  const db = {
    pluggyLink: {
      findFirst: ({ where }) => {
        assert.deepEqual(where, {
          userId: "owner",
          creditCardId: "card",
          creditCard: { is: { userId: "owner", archivedAt: null } },
        });
        return link;
      },
      update: ({ data }) => {
        reviewUpdates.push(data);
        link.pendingReview = data.pendingReview;
      },
    },
    pluggyCardTransaction: {
      findMany: ({ where }) => {
        assert.equal(where.creditCardId, "card");
        return identities.map((entry) => ({
          ...entry,
          cardExpense: expenses[0]
            ? { ...expenses[0], amount: decimal(expenses[0].amount) }
            : { userId: "owner", cardId: "card", adjustmentKind: null, amount: decimal(40) },
        }));
      },
      create: ({ data }) => identities.push(data),
    },
    cardExpense: {
      findMany: () => (fee ? (feePresent ? [{ ...original, description: "Tarifa" }] : []) : [original]),
      groupBy: () => [],
      findFirst: ({ where }) => {
        assert.deepEqual({ userId: where.userId, cardId: where.cardId }, { userId: "owner", cardId: "card" });
        return where.id === originalId ? original : null;
      },
      aggregate: ({ where }) => {
        assert.equal(where.originalExpenseId, original.id);
        return { _sum: { amount: decimal(-existingRefund) } };
      },
      create: ({ data }) => {
        expenses.push(data);
        return { id: "adjustment" };
      },
    },
    $transaction(callback, options) {
      assert.equal(options.isolationLevel, "Serializable");
      return callback(db);
    },
  };
  globalThis.adjustmentDb = db;
  return { expenses, identities, reviewUpdates };
}

async function preview() {
  const result = await loadPluggyCardAdjustment(request);
  assert.equal(result.ok, true, result.error);
  return result.data;
}

test("applies a partial refund once and retains unrelated pending reviews", async () => {
  const { expenses, identities, reviewUpdates } = fixture({ existingRefund: 25 });
  const { version, candidates } = await preview();
  assert.equal(candidates[0].suggested, true);
  const input = { ...request, version, originalExpenseId: original.id };
  assert.deepEqual(await approvePluggyCardAdjustment(input), {
    ok: true,
    data: { id: "adjustment", alreadyLinked: false },
  });
  assert.equal(expenses[0].amount, -40);
  assert.equal(expenses[0].adjustmentKind, "refund");
  assert.equal(expenses[0].originalExpenseId, original.id);
  assert.equal(expenses[0].paidAt, undefined);
  assert.equal(identities[0].cardExpenseId, "adjustment");
  assert.equal(reviewUpdates[0].pendingReview.initialReviewed, "2026-12-01");
  assert.deepEqual(
    reviewUpdates[0].pendingReview.rows.map((row) => row.externalId),
    ["other"],
  );
  assert.deepEqual(await approvePluggyCardAdjustment(input), {
    ok: true,
    data: { id: "adjustment", alreadyLinked: true },
  });
  assert.equal(expenses.length, 1);
});

test("requires a matching source version, linked owner and refundable balance", async () => {
  let f = fixture({ existingRefund: 65 });
  let { version } = await preview();
  assert.equal(
    (await approvePluggyCardAdjustment({ ...request, version, originalExpenseId: "other" })).error,
    "adjustmentOriginal",
  );
  assert.equal(
    (await approvePluggyCardAdjustment({ ...request, version, originalExpenseId: original.id })).error,
    "adjustmentExceeds",
  );
  assert.equal(f.expenses.length, 0);
  f = fixture({ queueChanged: true });
  ({ version } = await preview());
  assert.equal(
    (await approvePluggyCardAdjustment({ ...request, version, originalExpenseId: original.id })).error,
    "adjustmentChanged",
  );
  assert.equal(f.expenses.length, 0);
});

test("records a fee as a positive adjustment with no original purchase", async () => {
  const { expenses } = fixture({ fee: true });
  const { version, candidates } = await preview();
  assert.deepEqual(candidates, []);
  assert.equal((await approvePluggyCardAdjustment({ ...request, version })).ok, true);
  assert.equal(expenses[0].amount, 40);
  assert.equal(expenses[0].adjustmentKind, "fee");
  assert.equal(expenses[0].originalExpenseId, null);
});

test("attaches a previously recorded fee without creating or changing an expense", async () => {
  const { expenses, identities } = fixture({ fee: true, feePresent: true });
  const { version, candidates } = await preview();
  assert.equal(candidates[0].id, original.id);
  assert.equal(candidates[0].suggested, true);
  const result = await approvePluggyCardAdjustment({ ...request, version, existingExpenseId: candidates[0].id });
  assert.equal(result.ok, true, result.error);
  assert.equal(expenses.length, 0);
  assert.equal(identities[0].cardExpenseId, original.id);
  assert.equal(identities[0].matchReason, "manual");
});
