import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakeDb, decimal, loadWithStubs } from "./fixtures/fake-prisma.mjs";

const pure = await loadWithStubs("../../lib/ai/categorize.ts", {});
const {
  buildCategorizePayload,
  chunk,
  confidenceLevel,
  deriveRuleOffers,
  normalizeCategorizeResponse,
  rulePattern,
  scrubText,
  sizeBucket,
} = pure;

const parseCalls = [];
let respond = () => ({ items: [] });
globalThis.categorizeUser = { id: "u1", name: "Joana Ribeiro Prado", email: "joana.prado@example.com" };

const aiStubs = {
  "next/cache": "export const revalidatePath = () => {};",
  "next-intl/server": "export const getTranslations = async () => (key) => key;",
  "@/lib/session": "export const requireUser = async () => globalThis.categorizeUser;",
  "@/lib/ai/client": `
    export const getAiClient = async () => globalThis.categorizeAi;
    export const describeAiError = async () => "apiError";
  `,
};
const request = await loadWithStubs("../../lib/ai/categorize-request.ts", aiStubs);
const actions = await loadWithStubs("../../lib/actions/ai-categorize.ts", aiStubs);

globalThis.categorizeAi = {
  model: "claude-haiku-5-5",
  client: {
    messages: {
      parse: async (args) => {
        parseCalls.push(args);
        const result = respond(args);
        if (result instanceof Error) throw result;
        if (result && result.stop_reason) return result;
        return { stop_reason: "end_turn", parsed_output: result };
      },
    },
  },
};

const categories = [
  { id: "food", name: "Alimentação", kind: "DESPESA" },
  { id: "transport", name: "Transporte", kind: "DESPESA" },
  { id: "salary", name: "Salário", kind: "RECEITA" },
];

function entry(id, description, amount, extra = {}) {
  return {
    id,
    source: "transaction",
    description,
    merchantName: null,
    amount,
    date: "2026-12-10",
    account: "checking",
    ...extra,
  };
}

test("chunk splits rows into batches of at most 100", () => {
  const rows = Array.from({ length: 250 }, (_, index) => index);
  assert.deepEqual(
    chunk(rows).map((batch) => batch.length),
    [100, 100, 50],
  );
  assert.deepEqual(chunk([], 100), []);
  assert.deepEqual(
    chunk([1, 2, 3], 0).map((batch) => batch.length),
    [1, 1, 1],
  );
});

test("amounts are sent only as a direction and a size range", () => {
  assert.equal(sizeBucket(-19.99), "under_20");
  assert.equal(sizeBucket(20), "20_100");
  assert.equal(sizeBucket(-499.99), "100_500");
  assert.equal(sizeBucket(1999), "500_2000");
  assert.equal(sizeBucket(-2000), "2000_10000");
  assert.equal(sizeBucket(15000), "over_10000");
});

test("the payload keeps only minimal fields and strips personal data", () => {
  const { items, keys } = buildCategorizePayload(
    [
      entry("tx_secret_1", "PIX ENVIADO JOANA PRADO CPF 123.456.789-09", -1234.56, {
        merchantName: "Padaria do Bairro",
      }),
      entry("card_secret_2", "Pagamento joana.prado@example.com tel 11 98765-4321", 87.3, {
        source: "card",
        account: "credit_card",
      }),
      entry("tx_3", "Salário Ribeiro", 5000, { account: null, date: "not a date" }),
    ],
    ["Joana Ribeiro Prado", "joana.prado@example.com"],
  );
  const json = JSON.stringify(items);
  for (const leak of [
    "tx_secret_1",
    "card_secret_2",
    "1234.56",
    "87.3",
    "Joana",
    "JOANA",
    "PRADO",
    "Ribeiro",
    "123.456",
    "98765",
    "example.com",
  ]) {
    assert.ok(!json.includes(leak), `payload leaks ${leak}: ${json}`);
  }
  for (const item of items) {
    assert.deepEqual(Object.keys(item).sort(), [
      "account",
      "date",
      "description",
      "direction",
      "key",
      "merchant",
      "size",
    ]);
  }
  assert.deepEqual(
    items.map((item) => [item.key, item.direction, item.size, item.account, item.date]),
    [
      ["e1", "out", "500_2000", "checking", "2026-12-10"],
      ["e2", "in", "20_100", "credit_card", "2026-12-10"],
      ["e3", "in", "2000_10000", null, ""],
    ],
  );
  assert.equal(items[0].description, "PIX ENVIADO CPF #");
  assert.equal(items[0].merchant, "Padaria do Bairro");
  assert.equal(items[2].description, "Salário");
  assert.equal(keys.get("e2").id, "card_secret_2");
  assert.equal(scrubText("Uber 1234 viagem"), "Uber 1234 viagem");
  assert.equal(scrubText("x".repeat(300)).length, 120);
});

test("normalization drops unknown keys, unknown or mismatched categories and low scores", () => {
  const { keys } = buildCategorizePayload([
    entry("a", "Ifood", -40),
    entry("b", "Uber", -25),
    entry("c", "Salário", 5000),
    entry("d", "Mercado", -300),
    entry("e", "Restaurante", -90),
    entry("f", "Posto", -200),
    entry("g", "Livraria", -60),
  ]);
  const { suggestions, malformed } = normalizeCategorizeResponse(
    {
      items: [
        { key: "e1", categoryId: "food", confidence: 0.92 },
        { key: "e1", categoryId: "transport", confidence: 0.99 },
        { key: "e2", categoryId: "salary", confidence: 0.9 },
        { key: "e3", categoryId: "salary", confidence: "0.7" },
        { key: "e4", categoryId: "invented", confidence: 0.95 },
        { key: "e5", categoryId: "food", confidence: 0.2 },
        { key: "e6", categoryId: "transport", confidence: 85 },
        { key: "e7", categoryId: "food", confidence: Number.NaN },
        { key: "e99", categoryId: "food", confidence: 0.9 },
        { key: "e7", categoryId: "food", confidence: 0.4 },
        null,
        "garbage",
      ],
    },
    keys,
    categories,
  );
  assert.equal(malformed, false);
  assert.deepEqual(
    suggestions.map((item) => [item.id, item.categoryId, item.confidence, item.level]),
    [
      ["a", "food", 0.92, "high"],
      ["b", null, 0, null],
      ["c", "salary", 0.7, "medium"],
      ["d", null, 0, null],
      ["e", null, 0, null],
      ["f", "transport", 0.85, "high"],
      ["g", "food", 0.4, "low"],
    ],
  );
});

test("confidence thresholds and malformed output", () => {
  assert.equal(confidenceLevel(0.8), "high");
  assert.equal(confidenceLevel(0.79), "medium");
  assert.equal(confidenceLevel(0.55), "medium");
  assert.equal(confidenceLevel(0.54), "low");
  const { keys } = buildCategorizePayload([entry("a", "Ifood", -40)]);
  for (const raw of [null, "items", [], { items: "nope" }, { result: [] }]) {
    const result = normalizeCategorizeResponse(raw, keys, categories);
    assert.equal(result.malformed, true);
    assert.deepEqual(
      result.suggestions.map((item) => item.categoryId),
      [null],
    );
  }
  const low = normalizeCategorizeResponse(
    { items: [{ key: "e1", categoryId: "food", confidence: 0.3 }] },
    keys,
    categories,
  );
  assert.equal(low.suggestions[0].level, "low");
  const over = normalizeCategorizeResponse(
    { items: [{ key: "e1", categoryId: "food", confidence: 140 }] },
    keys,
    categories,
  );
  assert.equal(over.suggestions[0].categoryId, null);
});

test("rule offers come from accepted patterns and skip generic or conflicting ones", () => {
  assert.deepEqual(rulePattern("Padaria Pão Quente"), { operator: "exact", pattern: "Padaria Pão Quente" });
  assert.deepEqual(rulePattern("UBER *TRIP 1234 SAO PAULO"), { operator: "contains", pattern: "UBER *TRIP" });
  assert.equal(rulePattern("PIX ENVIADO 12345 Maria"), null);
  assert.equal(rulePattern("12345"), null);
  assert.equal(rulePattern("Pagamento de boleto"), null);

  const offers = deriveRuleOffers(
    [
      { source: "transaction", description: "UBER *TRIP 1111", categoryId: "transport" },
      { source: "transaction", description: "Uber *Trip 2222", categoryId: "transport" },
      { source: "card", description: "Padaria Pão Quente", categoryId: "food" },
      { source: "transaction", description: "Loja X 1", categoryId: "food" },
      { source: "transaction", description: "Loja X 2", categoryId: "transport" },
      { source: "transaction", description: "Netflix", categoryId: "food" },
      { source: "transaction", description: "PIX ENVIADO 999", categoryId: "food" },
    ],
    new Set(["all|exact|netflix"]),
  );
  assert.deepEqual(offers, [
    { scope: "bank", operator: "contains", pattern: "UBER *TRIP", categoryId: "transport", count: 2 },
    { scope: "card", operator: "exact", pattern: "Padaria Pão Quente", categoryId: "food", count: 1 },
  ]);
});

test("requests are batched and failures are reported", async () => {
  const { requestCategorySuggestions } = request;
  parseCalls.length = 0;
  respond = (args) => ({
    items: JSON.parse(args.messages[0].content).map((item) => ({ key: item.key, categoryId: "food", confidence: 0.9 })),
  });
  const rows = Array.from({ length: 230 }, (_, index) => entry(`id${index}`, `Compra ${index}`, -10));
  const result = await requestCategorySuggestions(globalThis.categorizeAi, rows, categories, []);
  assert.equal(result.ok, true);
  assert.equal(result.suggestions.length, 230);
  assert.deepEqual(
    parseCalls.map((call) => JSON.parse(call.messages[0].content).length),
    [100, 100, 30],
  );
  assert.ok(parseCalls.every((call) => call.output_config.format && call.system.includes('"id":"food"')));

  respond = () => ({ stop_reason: "refusal", parsed_output: null });
  assert.deepEqual(await requestCategorySuggestions(globalThis.categorizeAi, rows.slice(0, 2), categories, []), {
    ok: false,
    reason: "refusal",
  });
  respond = () => ({ stop_reason: "max_tokens", parsed_output: null });
  assert.equal(
    (await requestCategorySuggestions(globalThis.categorizeAi, rows.slice(0, 2), categories, [])).reason,
    "incomplete",
  );
  respond = () => new SyntaxError("Unexpected token");
  assert.equal(
    (await requestCategorySuggestions(globalThis.categorizeAi, rows.slice(0, 2), categories, [])).reason,
    "malformed",
  );
  respond = () => null;
  assert.equal(
    (await requestCategorySuggestions(globalThis.categorizeAi, rows.slice(0, 2), categories, [])).reason,
    "malformed",
  );
});

function fakeTables() {
  const account = { name: "Conta da Joana", type: "DIGITAL" };
  const tx = (id, description, amount, extra = {}) => ({
    id,
    userId: "u1",
    description,
    amount: decimal(amount),
    date: new Date(`2026-12-${String(10 + (Number(id.replace(/\D/g, "")) % 10)).padStart(2, "0")}T00:00:00Z`),
    kind: amount < 0 ? "SAIDA" : "ENTRADA",
    categoryId: null,
    merchant: null,
    account,
    ...extra,
  });
  return {
    category: [
      ...categories.map((category) => ({ ...category, userId: "u1" })),
      { id: "foreign", name: "Outro", kind: "DESPESA", userId: "u2" },
    ],
    transaction: [
      tx("t1", "IFOOD *RESTAURANTE", -45, { merchant: { name: "iFood" } }),
      tx("t2", "UBER *TRIP 1234", -28),
      tx("t3", "Salário empresa", 5200),
      tx("t4", "Transferência para reserva", -800, { kind: "MOVIMENTACAO" }),
      tx("t5", "Mercado já categorizado", -300, { categoryId: "food" }),
      tx("t6", "Outro usuário", -10, { userId: "u2" }),
    ],
    cardExpense: [
      {
        id: "c1",
        userId: "u1",
        description: "Posto Shell",
        amount: decimal(210),
        date: new Date("2026-12-15T00:00:00Z"),
        categoryId: null,
        adjustmentKind: null,
        merchant: null,
        card: { name: "Nubank" },
      },
      {
        id: "c2",
        userId: "u1",
        description: "Estorno",
        amount: decimal(-50),
        date: new Date("2026-12-16T00:00:00Z"),
        categoryId: null,
        adjustmentKind: "refund",
        merchant: null,
        card: { name: "Nubank" },
      },
    ],
    importRule: [{ userId: "u1", scope: "bank", operator: "exact", normalizedPattern: "netflix" }],
  };
}

test("suggesting loads only the user's uncategorized entries and sends no identifiers", async () => {
  globalThis.fakeDb = createFakeDb(fakeTables());
  parseCalls.length = 0;
  respond = (args) => ({
    items: JSON.parse(args.messages[0].content).map((item) => ({
      key: item.key,
      categoryId: item.direction === "in" ? "salary" : item.description.startsWith("UBER") ? "transport" : "food",
      confidence: item.description.startsWith("Posto") ? 0.5 : 0.9,
    })),
  });
  const result = await actions.suggestEntryCategories();
  assert.equal(result.ok, true);
  assert.deepEqual(result.data.items.map((item) => [item.source, item.id, item.categoryId, item.level]).sort(), [
    ["card", "c1", "food", "low"],
    ["transaction", "t1", "food", "high"],
    ["transaction", "t2", "transport", "high"],
    ["transaction", "t3", "salary", "high"],
  ]);
  assert.equal(result.data.more, 0);
  assert.deepEqual(result.data.ruleKeys, ["bank|exact|netflix"]);
  const sent = parseCalls[0].messages[0].content;
  for (const leak of ["t1", "c1", "Joana", "Conta da", "Nubank", "u1", "45", "5200"]) {
    assert.ok(!sent.includes(leak), `request leaks ${leak}`);
  }

  const excluded = await actions.suggestEntryCategories(["t1", "t2", "t3"]);
  assert.deepEqual(
    excluded.data.items.map((item) => item.id),
    ["c1"],
  );
  assert.equal((await actions.suggestEntryCategories([42])).ok, false);
});

test("applying never overrides an existing category and checks ownership and kind", async () => {
  const tables = fakeTables();
  globalThis.fakeDb = createFakeDb(tables);
  const result = await actions.applyEntryCategories([
    { id: "t1", source: "transaction", categoryId: "food" },
    { id: "t2", source: "transaction", categoryId: "salary" },
    { id: "t3", source: "transaction", categoryId: "salary" },
    { id: "t4", source: "transaction", categoryId: "food" },
    { id: "t5", source: "transaction", categoryId: "transport" },
    { id: "t6", source: "transaction", categoryId: "food" },
    { id: "c1", source: "card", categoryId: "transport" },
    { id: "c2", source: "card", categoryId: "food" },
    { id: "t2", source: "transaction", categoryId: "foreign" },
  ]);
  assert.deepEqual(result, { ok: true, data: { applied: 3, skipped: 6 } });
  const category = (table, id) => tables[table].find((row) => row.id === id).categoryId;
  assert.equal(category("transaction", "t1"), "food");
  assert.equal(category("transaction", "t2"), null);
  assert.equal(category("transaction", "t3"), "salary");
  assert.equal(category("transaction", "t4"), null);
  assert.equal(category("transaction", "t5"), "food");
  assert.equal(category("transaction", "t6"), null);
  assert.equal(category("cardExpense", "c1"), "transport");
  assert.equal(category("cardExpense", "c2"), null);
  assert.ok(
    globalThis.fakeDb.calls
      .filter((call) => call.write === "updateMany")
      .every((call) => call.where.userId === "u1" && call.where.categoryId === null),
  );
  assert.equal((await actions.applyEntryCategories([])).ok, false);
});
