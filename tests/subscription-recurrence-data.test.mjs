import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "server-only": "",
  "@/lib/dates": `
    export const todayUtc = () => new Date('2026-12-15');
    export const isoDay = d => d.toISOString().slice(0, 10);
  `,
  "@/lib/merchants/data": `
    export const merchantSelect = { id: true, name: true, userId: true };
    export const toMerchantDTO = ({id, name}) => ({id, name});
  `,
  "@/lib/pluggy/invoice-evidence": "export const readPluggyInvoiceEvidence = x => x;",
  "@/lib/prisma": `export const prisma = new Proxy({}, {get: (_, key) => globalThis.recurrenceFixture[key]});`,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../lib/subscription-recurrence-data.ts", import.meta.url))],
  bundle: true,
  platform: "node",
  write: false,
  format: "esm",
  plugins: [
    {
      name: "subscription-read-stubs",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path }) =>
          Object.hasOwn(stubs, path) ? { path, namespace: "fixture" } : null,
        );
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { getSubscriptionRecurrences } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);
const amount = (value) => ({ toNumber: () => value });
const owner = "owner";
const source = { id: "funding-source", name: "Everyday" };
const merchant = { id: "service", name: "Streamflix", userId: null };

function bank(description, dates = ["2026-10-10", "2026-11-10", "2026-12-10"], options = {}) {
  return dates.map((date, index) => ({
    id: `${description}-${date}`,
    date: new Date(date),
    description,
    amount: amount(-(options.amounts?.[index] ?? 24.9)),
    account: options.account ?? source,
    merchant: options.merchant ?? merchant,
    category: options.category ?? null,
    statementImportIdentities: options.statementImportIdentities ?? [],
    subscriptionCharge: options.subscriptionId
      ? { userId: owner, subscriptionId: options.subscriptionId, subscription: { userId: owner } }
      : null,
  }));
}

function active(overrides = {}) {
  return {
    id: "subscription",
    name: "Streamflix",
    plan: "Family",
    merchantId: merchant.id,
    accountId: source.id,
    cardId: null,
    amount: amount(24.9),
    billingDay: 10,
    intervalUnit: "MONTH",
    intervalCount: 1,
    nextChargeDate: new Date("2026-12-10"),
    introEndsAt: null,
    ...overrides,
  };
}

function fixture({ transactions = [], cards = [], links = [], subscriptions = [], settlements = [] } = {}) {
  globalThis.recurrenceFixture = {
    transaction: {
      findMany: ({ where, take }) => {
        assert.equal(where.userId, owner);
        assert.deepEqual(where.account, { userId: owner, archivedAt: null });
        assert.equal(where.kind, "SAIDA");
        assert.equal(where.amount.lt, 0);
        assert.equal(where.transferGroupId, null);
        assert.deepEqual(where.cofrinhoMovement, { is: null });
        assert.deepEqual(where.investmentMovementMatch, { is: null });
        assert.equal(where.date.lte.toISOString(), "2026-12-15T00:00:00.000Z");
        assert.equal(take, 5_000);
        return transactions;
      },
    },
    cardExpense: {
      findMany: ({ where, take }) => {
        assert.equal(where.userId, owner);
        assert.deepEqual(where.card, { userId: owner, archivedAt: null });
        assert.equal(where.amount.gt, 0);
        assert.equal(where.adjustmentKind, null);
        assert.equal(where.originalExpenseId, null);
        assert.deepEqual(where.adjustments, { none: { adjustmentKind: "refund" } });
        assert.equal(take, 5_000);
        return cards;
      },
    },
    pluggyLink: {
      findMany: ({ where }) => {
        assert.equal(where.userId, owner);
        assert.deepEqual(where.creditCard, { userId: owner, archivedAt: null });
        return links;
      },
    },
    subscription: {
      findMany: ({ where }) => {
        assert.deepEqual(where, { userId: owner, status: "ACTIVE" });
        return subscriptions;
      },
    },
    debt: {
      findMany: ({ where }) => {
        assert.equal(where.userId, owner);
        assert.deepEqual(
          where.settleTransactionId.in,
          transactions.map(({ id }) => id),
        );
        return settlements;
      },
    },
  };
}

test("hides a known plan and keeps another plan at the same merchant and funding source", async () => {
  fixture({
    subscriptions: [active()],
    transactions: [...bank("Streamflix Family"), ...bank("Streamflix Basic", undefined, { amounts: [12, 12, 12] })],
  });
  const data = await getSubscriptionRecurrences(owner);
  assert.equal(data.suggestions.length, 1);
  assert.equal(data.suggestions[0].name, "Streamflix Basic");
  assert.equal(data.suggestions[0].merchant.id, merchant.id);
  assert.deepEqual(data.priceChanges, []);
});

test("uses linked ledger charges to prove a price change outside an introductory offer", async () => {
  const transactions = bank("Streamflix Family", ["2026-10-10", "2026-11-10"], {
    amounts: [24.9, 29.9],
    subscriptionId: "subscription",
  });
  fixture({ subscriptions: [active()], transactions });
  const changed = await getSubscriptionRecurrences(owner);
  assert.deepEqual(changed.priceChanges, [{ subscriptionId: "subscription", amountCents: 2_990, day: "2026-11-10" }]);
  assert.deepEqual(changed.suggestions, []);
  fixture({ subscriptions: [active({ introEndsAt: new Date("2026-11-15") })], transactions });
  assert.deepEqual((await getSubscriptionRecurrences(owner)).priceChanges, []);
});

test("suppresses a known recurring plan even when the price evidence is insufficient for a change", async () => {
  fixture({
    subscriptions: [active()],
    transactions: bank("Streamflix Family", undefined, { amounts: [29.9, 29.9, 29.9] }),
  });
  assert.deepEqual(await getSubscriptionRecurrences(owner), { suggestions: [], priceChanges: [] });
});

test("uses prior regular prices to identify a newly observed change", async () => {
  fixture({
    subscriptions: [active()],
    transactions: bank("Streamflix Family", ["2026-09-10", "2026-10-10", "2026-11-10", "2026-12-10"], {
      amounts: [24.9, 24.9, 29.9, 29.9],
    }),
  });
  const data = await getSubscriptionRecurrences(owner);
  assert.deepEqual(data.suggestions, []);
  assert.deepEqual(data.priceChanges, [{ subscriptionId: "subscription", amountCents: 2_990, day: "2026-12-10" }]);
});

test("preserves distinct weekly schedules and recognizes a saved truncated suggestion title", async () => {
  const long = "Streamflix Family movie and video subscription with offline downloads";
  fixture({
    subscriptions: [active({ name: long.slice(0, 60).trim(), plan: null })],
    transactions: bank(long),
  });
  assert.deepEqual(await getSubscriptionRecurrences(owner), { suggestions: [], priceChanges: [] });
  fixture({
    subscriptions: [active({ intervalUnit: "WEEK", billingDay: 4, nextChargeDate: new Date("2026-12-04") })],
    transactions: bank("Streamflix Family", ["2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14"]),
  });
  assert.equal((await getSubscriptionRecurrences(owner)).suggestions[0].intervalUnit, "WEEK");
});

test("excludes payables, invoice payments and recurring-looking installment lines known from the saved card evidence", async () => {
  const settled = bank("Private creditor");
  const cards = bank("Camera Purchase").map((expense, index) => ({
    ...expense,
    card: source,
    amount: amount(69.9),
    pluggyTransaction: {
      creditCardId: source.id,
      externalId: `provider:${index}`,
      sourcePluggyId: `bank-${index}`,
      sourceVersion: null,
    },
  }));
  fixture({ cards });
  assert.equal((await getSubscriptionRecurrences(owner)).suggestions.length, 1);
  fixture({
    transactions: [
      ...settled,
      ...bank("Pagamento fatura Everyday"),
      ...bank("Renamed camera payment", undefined, {
        statementImportIdentities: [{ accountId: source.id, sourceDescription: "Pagamento fatura Everyday" }],
      }),
    ],
    settlements: settled.map(({ id }) => ({ settleTransactionId: id })),
    cards,
    links: [
      {
        creditCardId: source.id,
        itemId: "item",
        providerAccountId: "provider-card",
        settings: { clientId: "client" },
        billReconciliationSnapshot: {
          clientId: "client",
          rows: cards.map(({ pluggyTransaction }) => ({
            ...pluggyTransaction,
            kind: "purchase",
            installment: { total: 3 },
          })),
        },
      },
    ],
  });
  assert.deepEqual(await getSubscriptionRecurrences(owner), { suggestions: [], priceChanges: [] });
});
