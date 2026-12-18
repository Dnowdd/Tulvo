import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "server-only": "",
  "next/cache": "export const revalidatePath = (path) => globalThis.importRulesFixture.revalidate(path);",
  "next-intl/server": "export const getTranslations = async () => key => key;",
  "@/lib/session": "export const requireUser = async () => globalThis.importRulesFixture.user;",
  "@/lib/prisma": "export const prisma = new Proxy({}, { get: (_, key) => globalThis.importRulesFixture.db[key] });",
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export * from "./lib/actions/import-rules.ts";
      export { loadImportRules } from "./lib/import-rules/data.ts";
      export { matchImportRules } from "./lib/import-rules/match.ts";
    `,
    resolveDir: fileURLToPath(new URL("../", import.meta.url)),
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  plugins: [
    {
      name: "import-rules-stubs",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path }) =>
          Object.hasOwn(stubs, path) ? { path, namespace: "import-rules" } : null,
        );
        builder.onLoad({ filter: /.*/, namespace: "import-rules" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { loadImportRules, matchImportRules, previewImportRule, saveImportRule, setImportRuleEnabled, removeImportRule } =
  await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

function rule(overrides) {
  return {
    id: "one",
    pattern: "Café & Pão",
    normalizedPattern: "cafe e pao",
    operator: "contains",
    scope: "all",
    enabled: true,
    description: null,
    categoryId: null,
    categoryKind: null,
    merchantId: null,
    tagIds: [],
    tags: [],
    ...overrides,
  };
}

test("matches normalized whole terms and resolves fields by specificity for bank and card data", () => {
  const rules = [
    rule({ id: "global", merchantId: "merchant", description: "Cafe" }),
    rule({ id: "specific", scope: "bank", merchantId: "custom" }),
    rule({ id: "exact", operator: "exact", description: "Breakfast", categoryId: "food", categoryKind: "DESPESA" }),
    rule({ id: "disabled", enabled: false, description: "Disabled" }),
  ];
  const bank = { scope: "bank", description: "PIX", detail: "CAFÉ & PÃO", kind: "DESPESA" };
  assert.deepEqual(matchImportRules(rules, bank), {
    description: "Breakfast",
    categoryId: "food",
    merchantId: "custom",
  });
  assert.deepEqual(matchImportRules([...rules].reverse(), bank), matchImportRules(rules, bank));
  assert.deepEqual(matchImportRules(rules, { ...bank, kind: "RECEITA" }), {
    description: "Breakfast",
    merchantId: "custom",
  });
  assert.deepEqual(matchImportRules(rules, { scope: "card", description: "Compra café e pão loja", kind: "DESPESA" }), {
    description: "Cafe",
    merchantId: "merchant",
  });
  assert.deepEqual(matchImportRules(rules, { scope: "card", description: "Cafe e paoaria", kind: "DESPESA" }), {});
});

const category = { id: "food", name: "Food", userId: "owner", kind: "DESPESA" };
const merchant = { id: "shop", name: "Shop", userId: null, updatedAt: new Date(0), imageType: null };
const input = {
  scope: "bank",
  operator: "contains",
  pattern: "Café & Pão",
  enabled: true,
  description: "Breakfast",
  categoryId: category.id,
  merchantId: merchant.id,
};

const tagRows = [
  { id: "trip", userId: "owner", name: "Trip", hue: 10 },
  { id: "work", userId: "owner", name: "Work", hue: 20 },
  { id: "alien", userId: "other", name: "Alien", hue: 30 },
];
const tagsOf = (relation) =>
  relation ? (relation.set ?? relation.connect).map(({ id }) => tagRows.find((tag) => tag.id === id)) : undefined;

function fixture({ loaded = [], duplicate = null, count = 0 } = {}) {
  const writes = [];
  const updates = [];
  const revalidations = [];
  const db = {
    importRule: {
      async findMany({ where }) {
        assert.equal(where.userId, "owner");
        return loaded;
      },
      async findUnique({ where }) {
        if (where.userId_scope_operator_normalizedPattern) {
          assert.equal(where.userId_scope_operator_normalizedPattern.userId, "owner");
          assert.equal(where.userId_scope_operator_normalizedPattern.normalizedPattern, "cafe e pao");
          return duplicate;
        }
        assert.equal(where.userId, "owner");
        return loaded.find(({ id, userId }) => id === where.id && userId === where.userId) ?? null;
      },
      async count({ where }) {
        assert.equal(where.userId, "owner");
        return count;
      },
      async create({ data }) {
        assert.equal(data.userId, "owner");
        writes.push(data);
        return { ...data, id: "created", category, merchant, tags: tagsOf(data.tags) };
      },
      async update({ where, data }) {
        assert.equal(where.userId, "owner");
        const current = loaded.find(({ id, userId }) => id === where.id && userId === where.userId);
        if (!current) throw Object.assign(new Error(), { code: "P2025" });
        updates.push(data);
        return { ...current, ...data, ...(data.tags && { tags: tagsOf(data.tags) }) };
      },
      async delete({ where }) {
        assert.equal(where.userId, "owner");
        if (!loaded.some(({ id, userId }) => id === where.id && userId === where.userId))
          throw Object.assign(new Error(), { code: "P2025" });
      },
    },
    tag: {
      async findMany({ where }) {
        assert.equal(where.userId, "owner");
        return tagRows.filter(({ id, userId }) => where.id.in.includes(id) && userId === where.userId);
      },
    },
    category: {
      async findFirst({ where }) {
        assert.equal(where.userId, "owner");
        if (where.id === "income") return { ...category, id: "income", kind: "RECEITA" };
        return where.id === category.id ? category : null;
      },
    },
    merchant: {
      async findFirst({ where }) {
        assert.deepEqual(where.OR, [{ userId: null }, { userId: "owner" }]);
        return where.id === merchant.id ? merchant : null;
      },
    },
    async $transaction(work, options) {
      assert.equal(options.isolationLevel, "Serializable");
      return work(db);
    },
  };
  globalThis.importRulesFixture = {
    user: { id: "owner", name: "Test User" },
    db,
    revalidate: (path) => revalidations.push(path),
  };
  return { writes, updates, revalidations };
}

test("scopes writes to the owner, validates targets, and toggles only enabled", async () => {
  const pending = rule({ id: "edit", userId: "owner", category, merchant });
  const { writes, updates, revalidations } = fixture({ loaded: [pending] });
  assert.deepEqual(await saveImportRule({ ...input, categoryId: "foreign" }), { ok: false, error: "category" });
  assert.deepEqual(await saveImportRule({ ...input, merchantId: "foreign" }), { ok: false, error: "merchant" });
  assert.deepEqual(await saveImportRule({ ...input, scope: "card", categoryId: "income" }), {
    ok: false,
    error: "category",
  });
  assert.deepEqual(await saveImportRule({ ...input, id: "foreign" }), { ok: false, error: "notFound" });
  assert.deepEqual(await removeImportRule("foreign"), { ok: false, error: "notFound" });
  assert.deepEqual(writes, []);
  assert.deepEqual(updates, []);
  assert.deepEqual(revalidations, []);

  const saved = await saveImportRule(input);
  assert.equal(saved.ok, true);
  assert.equal(writes[0].normalizedPattern, "cafe e pao");
  assert.equal(saved.data.merchant.name, "Shop");
  assert.equal((await setImportRuleEnabled({ id: pending.id, enabled: false })).data.enabled, false);
  assert.deepEqual(updates, [{ enabled: false }]);
});

test("loads only valid rule targets and previews matching rows without writes", async () => {
  const loaded = [
    rule({ id: "one", userId: "owner", category: { ...category, userId: "other" }, merchant }),
    rule({ id: "2", userId: "owner", category: null, merchant: { ...merchant, userId: "other" } }),
    rule({ id: "3", userId: "owner", category: null, merchant: null, operator: "exact", description: "More specific" }),
  ];
  const { writes, updates, revalidations } = fixture({ loaded });
  const rules = await loadImportRules("owner");
  assert.equal(rules[0].categoryId, null);
  assert.equal(rules[0].merchantName, "Shop");
  assert.equal(rules[1].merchantId, null);
  const result = await previewImportRule({ ...input, sampleText: "Cafe e Pao" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.data, {
    rows: [
      {
        id: "preview",
        scope: "bank",
        origin: "sample",
        date: null,
        description: "Cafe e Pao",
        amountCents: null,
        changes: { category: { before: null, after: "Food" } },
      },
    ],
    affectedCount: 1,
    sampledCount: 1,
    truncated: false,
  });
  assert.deepEqual(writes, []);
  assert.deepEqual(updates, []);
  assert.deepEqual(revalidations, []);
});

test("tags from every matching rule are merged by priority, capped, and skipped for other scopes", () => {
  const many = Array.from({ length: 12 }, (_, index) => `t${String(index).padStart(2, "0")}`);
  const rules = [
    rule({ id: "global", tagIds: ["a", "b"] }),
    rule({
      id: "exact",
      operator: "exact",
      pattern: "Cafe e Pao",
      normalizedPattern: "cafe e pao",
      tagIds: ["b", "c"],
    }),
    rule({ id: "card", scope: "card", tagIds: ["card-only"] }),
    rule({ id: "off", enabled: false, tagIds: ["off"] }),
    rule({ id: "empty" }),
  ];
  const bank = { scope: "bank", description: "Cafe e Pao", kind: "DESPESA" };
  assert.deepEqual(matchImportRules(rules, bank), { tagIds: ["b", "c", "a"] });
  assert.deepEqual(matchImportRules([...rules].reverse(), bank), { tagIds: ["b", "c", "a"] });
  assert.deepEqual(matchImportRules(rules, { ...bank, scope: "card" }), { tagIds: ["b", "c", "card-only", "a"] });
  assert.deepEqual(matchImportRules([rule({ tagIds: many })], bank).tagIds, many.slice(0, 10));
  assert.deepEqual(matchImportRules([rule({ id: "plain" })], bank), {});
});

test("saves a tag-only rule scoped to the owner and rejects foreign or excess tags", async () => {
  const { writes, updates } = fixture({ loaded: [rule({ id: "edit", userId: "owner", category, merchant })] });
  const tagOnly = { ...input, description: null, categoryId: null, merchantId: null };
  assert.deepEqual(await saveImportRule({ ...tagOnly, tagIds: [] }), { ok: false, error: "invalidInput" });
  assert.deepEqual(await saveImportRule({ ...tagOnly, tagIds: ["alien"] }), { ok: false, error: "tags" });
  assert.deepEqual(await saveImportRule({ ...tagOnly, tagIds: ["missing"] }), { ok: false, error: "tags" });
  assert.deepEqual(await saveImportRule({ ...tagOnly, tagIds: Array.from({ length: 11 }, (_, i) => `t${i}`) }), {
    ok: false,
    error: "invalidInput",
  });
  assert.deepEqual(writes, []);

  const created = await saveImportRule({ ...tagOnly, tagIds: ["trip", "work", "trip"] });
  assert.equal(created.ok, true);
  assert.deepEqual(writes[0].tags, { connect: [{ id: "trip" }, { id: "work" }] });
  assert.deepEqual(
    created.data.tags.map(({ name }) => name),
    ["Trip", "Work"],
  );

  const edited = await saveImportRule({ ...tagOnly, id: "edit", tagIds: ["work"] });
  assert.equal(edited.ok, true);
  assert.deepEqual(updates[0].tags, { set: [{ id: "work" }] });
  assert.deepEqual(edited.data.tags, [{ id: "work", name: "Work", hue: 20 }]);
});

test("loads only the owner's tags on a rule and previews the tags a rule would add", async () => {
  const loaded = [
    rule({
      id: "one",
      userId: "owner",
      pattern: "Other",
      normalizedPattern: "other",
      tags: [tagRows[1], tagRows[2], tagRows[0]],
    }),
    rule({ id: "two", userId: "owner", category: null, merchant: null, tags: [] }),
  ];
  fixture({ loaded });
  const [first] = await loadImportRules("owner");
  assert.deepEqual(first.tagIds, ["trip", "work"]);
  assert.deepEqual(
    first.tags.map(({ name }) => name),
    ["Trip", "Work"],
  );

  const result = await previewImportRule({
    ...input,
    categoryId: null,
    merchantId: null,
    description: null,
    tagIds: ["trip"],
    sampleText: "Cafe e Pao",
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.data.rows[0].changes, { tags: { before: null, after: "Trip" } });
});
