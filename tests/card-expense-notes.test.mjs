import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWithStubs, matches } from "./fixtures/fake-prisma.mjs";

const stubs = {
  "next/cache": "export const revalidatePath = () => {};",
  "next-intl/server":
    "export const getTranslations = async () => key => key; export const getLocale = async () => 'en-US';",
  "@/lib/session": "export const requireUser = async () => ({ id: 'owner' });",
  "@/lib/merchants/data": "export const resolveMerchantId = async () => null;",
  "@/lib/tags": "export const ownedTagIds = async () => [];",
  "@/lib/cards": "export const getCardInvoices = async () => [];",
};
const { createCardExpense } = await loadWithStubs("../../lib/actions/cards.ts", stubs);
const { cardExpenseWhere } = await loadWithStubs("../../lib/ai/finance-tools.ts", {});

function fixture() {
  const created = [];
  globalThis.fakeDb = {
    db: {
      creditCard: {
        findFirst: async ({ where }) => (where.userId === "owner" && where.id === "card" ? { id: "card" } : null),
      },
      category: { findFirst: async () => null },
      cardExpense: {
        create: async ({ data }) => {
          created.push(data);
        },
      },
    },
  };
  return created;
}

const base = { cardId: "card", categoryId: "", description: "Dinner", amount: 50, date: "2026-12-10" };

test("stores trimmed notes on a card purchase and keeps them empty when blank", async () => {
  const created = fixture();
  await createCardExpense({ ...base, notes: "  Table of 4\nSplit  " });
  await createCardExpense({ ...base, notes: "   " });
  await createCardExpense(base);
  assert.deepEqual(
    created.map(({ notes }) => notes),
    ["Table of 4\nSplit", null, null],
  );
});

test("rejects notes longer than 1000 characters without writing", async () => {
  const created = fixture();
  await assert.rejects(createCardExpense({ ...base, notes: "x".repeat(1001) }), { message: "notesLength" });
  await createCardExpense({ ...base, notes: "x".repeat(1000) });
  assert.equal(created.length, 1);
});

test("card purchase text search also looks into notes", () => {
  const rows = [
    { userId: "owner", description: "Market", notes: "Birthday cake", date: new Date("2026-12-01") },
    { userId: "owner", description: "Fuel", notes: null, date: new Date("2026-12-02") },
  ];
  const where = cardExpenseWhere("owner", { from: "2026-12-01", to: "2026-12-31", text: "birthday" });
  assert.deepEqual(
    rows.filter((row) => matches(row, where)).map(({ description }) => description),
    ["Market"],
  );
});
