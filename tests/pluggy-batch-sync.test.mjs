import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "server-only": "",
  "next/cache": "export const revalidatePath = (...args) => globalThis.batchFixture.revalidate(...args);",
  "next-intl/server": "export const getTranslations = async () => key => key;",
  "@/lib/prisma": "export const prisma = new Proxy({}, { get: (_, key) => globalThis.batchFixture.prisma[key] });",
  "@/lib/merchants/data": "export const loadMerchantCandidates = async () => [];",
  "@/lib/import-rules/data": `
    export const loadImportRules = (...args) => globalThis.batchFixture.rules(...args);
  `,
  "@/lib/pluggy/client": `
    export class PluggyError extends Error {}
    export const pluggyItem = (...args) => globalThis.batchFixture.item(...args);
    export const pluggyTransactions = (...args) => globalThis.batchFixture.transactions(...args);
  `,
  "@/lib/pluggy/card-details": "export const loadPluggyCardSnapshot = async () => undefined;",
  "@/lib/pluggy/connection": `
    export const pluggyAllowedUser = () => globalThis.batchFixture.user;
    export const getPluggyConnection = (...args) => globalThis.batchFixture.authorize(...args);
    export const getPluggySources = (...args) => globalThis.batchFixture.sources(...args);
    export const pluggyFailure = async (_, fallback) => ({ ok: false, error: fallback });
    export const pluggyOff = async () => ({ ok: false, error: 'off' });
  `,
  "@/lib/pluggy/sync-bank": `
    export const parsePluggyBankRows = (rows) => rows;
    export const syncBankLedger = async (_, input) => globalThis.batchFixture.apply(input);
  `,
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { loadPluggyCardReview, savePluggyCardReview, syncPluggyConnectionBatch, syncPluggyLink, stagePluggyCoverageRange, stagePluggyHistoryPreview } from "@/lib/actions/pluggy-sync";
      export { cardReviewVersion } from "@/lib/pluggy/sync-card";
      export { pluggyHistoryDigest, pluggyHistoryRows } from "@/lib/pluggy/history-preview";
      export { pluggyToday } from "@/lib/pluggy/statement";
    `,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  plugins: [
    {
      name: "pluggy-batch-stubs",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path }) =>
          Object.hasOwn(stubs, path) ? { path, namespace: "batch" } : null,
        );
        builder.onLoad({ filter: /.*/, namespace: "batch" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const {
  cardReviewVersion,
  loadPluggyCardReview,
  pluggyHistoryDigest,
  pluggyHistoryRows,
  pluggyToday,
  savePluggyCardReview,
  stagePluggyCoverageRange,
  stagePluggyHistoryPreview,
  syncPluggyConnectionBatch,
  syncPluggyLink,
} = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const itemId = "11000000-0000-4000-8000-000000000001";
const otherItemId = "11000000-0000-4000-8000-000000000002";
const foreignItemId = "11000000-0000-4000-8000-000000000003";
const userId = "owner";

function fixture({
  providerStatus = "UPDATED",
  beforeTransactions,
  providerRows = [],
  importRules = [],
  cardCandidates = [],
} = {}) {
  const configured = [itemId, otherItemId];
  const links = Array.from(["main", "secondary", "review", "other", "foreign"], (id) => ({
    id,
    itemId: id === "other" ? otherItemId : itemId,
    userId: id === "foreign" ? id : userId,
    providerAccountId: `provider-${id}`,
    bankAccountId: `local-${id}`,
    importFrom: new Date("2025-01-01T00:00:00.000Z"),
    name: id,
    lastAttemptAt: null,
    importMode: null,
  }));
  const pending = [{ date: "2025-01-01", amountCents: 1, description: "Review", detail: null, externalId: "review" }];
  links[2].pendingReview = { kind: "bank", initial: true, rows: pending };
  const runs = [];
  const requests = [];
  const applied = [];
  const stageFlags = [];
  const claims = [];
  const ruleReads = [];
  const cardExpenses = [];
  const cardIdentities = [];
  const revalidations = [];
  const failed = new Set(["provider-secondary"]);

  function select(where) {
    assert.equal(where.userId, userId);
    assert.ok(configured.includes(where.itemId));
    assert.equal(where.OR[0].bankAccount.is.archivedAt, null);
    assert.equal(where.OR[0].bankAccount.is.userId, userId);
    assert.equal(where.OR[1].creditCard.is.archivedAt, null);
    assert.equal(where.OR[1].creditCard.is.userId, userId);
    return links.filter(
      (link) =>
        link.userId === where.userId &&
        link.itemId === where.itemId &&
        (!where.id?.in || where.id.in.includes(link.id)),
    );
  }

  const prisma = {
    pluggySettings: {
      findUnique({ where }) {
        assert.deepEqual(where, { userId });
        return { itemIds: configured };
      },
    },
    pluggyLink: {
      findMany({ where, include }) {
        assert.equal(include.syncRuns.where.userId, userId);
        return select(where).map((link) => ({
          ...link,
          syncRuns: runs.filter((run) => run.linkId === link.id).slice(-1),
        }));
      },
      findFirst({ where }) {
        const link = where.itemId
          ? select(where).find(({ id, lastAttemptAt }) => id === where.id && lastAttemptAt === where.lastAttemptAt)
          : links.find(({ id, userId }) => id === where.id && userId === where.userId);
        return link ? structuredClone(link) : null;
      },
      updateMany({ where, data }) {
        if (!where.AND) {
          const link = select(where).find(
            ({ id, lastAttemptAt, importMode }) =>
              id === where.id && lastAttemptAt === where.lastAttemptAt && importMode === where.importMode,
          );
          if (link) Object.assign(link, data);
          return { count: link ? 1 : 0 };
        }
        const [scope, due, retry] = where.AND;
        const link = select(scope).find(({ id }) => id === scope.id);
        assert.equal(link.providerAccountId, scope.providerAccountId);
        assert.equal(data.lastAttemptAt - due.OR[1].lastAttemptAt.lte, 30_000);
        claims.push([link.id, retry]);
        if (retry.lastAttemptAt) {
          assert.equal(retry.syncRuns.some.userId, userId);
          assert.equal(retry.lastAttemptAt, link.lastAttemptAt);
          assert.equal(retry.syncRuns.some.startedAt, link.lastAttemptAt);
          assert.deepEqual(retry.syncRuns.some.status.in, ["failed", "partial", "blocked"]);
        }
        if (link.lastAttemptAt > due.OR[1].lastAttemptAt.lte) return { count: 0 };
        Object.assign(link, data);
        return { count: 1 };
      },
      update({ where, data }) {
        const link = links.find(({ id }) => id === where.id);
        if (where.lastAttemptAt) assert.equal(where.lastAttemptAt, link.lastAttemptAt);
        Object.assign(link, Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)));
      },
    },
    pluggySyncRun: {
      create({ data }) {
        assert.equal(data.userId, userId);
        const id = `run-${runs.length}`;
        runs.push({ id, ...data });
        return { id };
      },
      update({ where, data }) {
        assert.equal(where.userId, userId);
        Object.assign(
          runs.find(({ id }) => id === where.id),
          data,
        );
      },
      updateMany(args) {
        this.update(args);
      },
    },
    pluggyCardTransaction: {
      findMany: async () => [],
      create: async ({ data }) => cardIdentities.push(data),
    },
    cardExpense: {
      findMany: async () => cardCandidates,
      findFirst: async () => null,
      create: async ({ data }) => {
        cardExpenses.push(data);
        return { id: `card-expense-${cardExpenses.length}` };
      },
    },
    $transaction: (fn) => fn(prisma),
  };
  globalThis.batchFixture = {
    user: { id: userId },
    prisma,
    rules(owner, tx) {
      assert.equal(owner, userId);
      if (tx) assert.equal(tx, prisma);
      ruleReads.push(tx ? "transaction" : "preview");
      return importRules;
    },
    authorize(owner) {
      assert.equal(owner, userId);
      requests.push("auth");
      return { apiKey: "test-only", clientId: "fixture", itemIds: configured };
    },
    item(key, id) {
      assert.equal(key, "test-only");
      assert.equal(id, itemId);
      requests.push("item");
      return Promise.resolve({ id, status: providerStatus });
    },
    sources(connection) {
      assert.deepEqual(connection, { apiKey: "test-only", itemIds: [itemId] });
      requests.push("sources");
      return links.map((link) => ({
        id: link.providerAccountId,
        itemId: link.itemId,
        currencyCode: "BRL",
        balance: 150,
        ...(link.creditCardId ? { type: "CREDIT", subtype: "CREDIT_CARD" } : { type: "BANK" }),
      }));
    },
    async transactions(key, id) {
      assert.equal(key, "test-only");
      requests.push(id);
      if (failed.has(id)) throw new Error("simulated provider timeout");
      beforeTransactions?.(links);
      return providerRows;
    },
    apply({ user, accountId, rows, stageOnly, holdFetchedForReview, holdPreviousForReview }) {
      assert.equal(user.id, userId);
      applied.push(accountId);
      stageFlags.push({ stageOnly, holdFetchedForReview, holdPreviousForReview });
      if (stageOnly) return { blocked: false, rows, entries: [], added: 0, alreadyPresent: 0 };
      return { blocked: false, rows: [], entries: [], added: 1, alreadyPresent: 1 };
    },
    revalidate: (...params) => revalidations.push(params),
  };
  return {
    links,
    runs,
    requests,
    claims,
    applied,
    failed,
    revalidations,
    stageFlags,
    ruleReads,
    cardExpenses,
    cardIdentities,
  };
}

test("a connection batch shares authorization and reads once, retaining separate failures and initial reviews", async () => {
  const { requests, applied, claims, runs, revalidations } = fixture();
  const result = await syncPluggyConnectionBatch({ itemId });
  assert.ok(result.ok);
  assert.deepEqual(result.data.links, [
    { id: "main", status: "success", added: 1, review: 0, alreadyPresent: 1 },
    { id: "secondary", status: "failed", error: "failed" },
    { id: "review", status: "success", added: 0, review: 1, alreadyPresent: 0 },
  ]);
  assert.deepEqual(result.data.retryLinkIds, ["secondary"]);
  assert.equal(Date.parse(result.data.retryAt), runs[1].startedAt.getTime() + 30_000);
  assert.deepEqual(requests, ["auth", "item", "sources", "provider-main", "provider-secondary"]);
  assert.deepEqual(
    claims.map(([id]) => id),
    ["main", "secondary"],
  );
  assert.deepEqual(applied, ["local-main"]);
  assert.deepEqual(revalidations, [["/", "layout"]]);
});

test("only owned, previously failed links in the selected item can be retried after their cooldown", async () => {
  const { links, runs, requests, claims, failed } = fixture();
  assert.deepEqual(await syncPluggyConnectionBatch({ itemId: foreignItemId }), {
    ok: false,
    error: "unavailable",
    retryable: false,
  });
  await syncPluggyConnectionBatch({ itemId });
  const before = requests.length;
  for (const id of ["main", "other", "foreign"]) {
    assert.deepEqual(await syncPluggyConnectionBatch({ itemId, retryLinkIds: [id] }), {
      ok: false,
      error: "unavailable",
      retryable: false,
    });
  }
  const waiting = await syncPluggyConnectionBatch({ itemId, retryLinkIds: ["secondary"] });
  assert.deepEqual(waiting.data.links, [{ id: "secondary", status: "skipped", error: "busy" }]);
  assert.deepEqual(waiting.data.retryLinkIds, ["secondary"]);
  assert.equal(requests.length, before);

  links[1].lastAttemptAt = new Date(Date.now() - 31_000);
  runs[1].startedAt = links[1].lastAttemptAt;
  failed.clear();
  const retried = await syncPluggyConnectionBatch({ itemId, retryLinkIds: ["secondary"] });
  assert.deepEqual(retried.data, {
    links: [{ id: "secondary", status: "success", added: 1, review: 0, alreadyPresent: 1 }],
    retryLinkIds: [],
    retryAt: null,
  });
  assert.deepEqual(requests.slice(before), ["auth", "item", "sources", "provider-secondary"]);
  assert.deepEqual(
    claims.map(([id]) => id),
    ["main", "secondary", "secondary", "secondary"],
  );
});

test("a partial collection is independently retryable and a recently completed link is skipped", async () => {
  const { failed, links, runs } = fixture({ providerStatus: "OUTDATED" });
  failed.clear();
  links[1].lastAttemptAt = new Date();
  runs.push({ id: "manual", linkId: "secondary", status: "success", startedAt: links[1].lastAttemptAt });
  const result = await syncPluggyConnectionBatch({ itemId });
  assert.ok(result.ok);
  assert.deepEqual(
    result.data.links.map(({ id, status }) => [id, status]),
    [
      ["main", "partial"],
      ["secondary", "skipped"],
      ["review", "success"],
    ],
  );
  assert.deepEqual(result.data.retryLinkIds, ["main"]);
});

test("consulting updates the provider snapshot without fetching transactions or altering pending review or cursor", async () => {
  const { links, requests, applied, runs } = fixture();
  const link = links[2];
  link.importMode = "consult";
  link.lastSyncedAt = new Date("2025-07-01T00:00:00.000Z");
  const pending = structuredClone(link.pendingReview);
  assert.deepEqual(await syncPluggyLink(link.id), { ok: true, data: { added: 0, alreadyPresent: 0, review: 0 } });
  assert.deepEqual(requests, ["auth", "item", "sources"]);
  assert.deepEqual(applied, []);
  assert.equal(runs[0].trigger, "consultation");
  assert.equal(link.lastSyncedAt.toISOString(), "2025-07-01T00:00:00.000Z");
  assert.equal(link.lastResult.windowAnchorAt, "2025-07-01T00:00:00.000Z");
  assert.equal(link.lastResult.bankBalance.availableCents, 15_000);
  assert.deepEqual(link.pendingReview, pending);
});

test("an empty complete initial sync clears each review gate while older card purchases still stage for review", async () => {
  const initial = fixture();
  initial.links[2].pendingReview.rows = [];
  assert.ok((await syncPluggyLink("review")).ok);
  assert.deepEqual(initial.links[2].pendingReview, { kind: "bank", rows: [] });

  const card = initial.links[0];
  card.bankAccountId = null;
  card.creditCardId = "local-card";
  assert.ok((await syncPluggyLink("main")).ok);
  assert.deepEqual(card.pendingReview, { kind: "card", initialReviewed: pluggyToday(), rows: [] });

  const today = pluggyToday();
  const rows = [{ id: "posted-purchase", date: today, description: "Coffee shop", amount: 20, type: "DEBIT" }];
  const older = fixture({ providerRows: rows });
  const cardHistory = older.links[0];
  cardHistory.bankAccountId = null;
  cardHistory.creditCardId = "local-card";
  cardHistory.importMode = "automatic";
  cardHistory.lastSyncedAt = new Date("2026-01-01T00:00:00.000Z");
  cardHistory.pendingReview = { kind: "card", initialReviewed: "2026-01-01", rows: [] };
  const range = { firstDay: today, lastDay: today };
  const digest = pluggyHistoryDigest(cardHistory, range, pluggyHistoryRows(cardHistory, rows, range));
  const staged = await stagePluggyHistoryPreview({ id: "main", fromDay: today, toDay: today, digest });
  assert.deepEqual(staged, { ok: true, data: { added: 0, review: 1, alreadyPresent: 0, coverageConfirmed: true } });
  assert.equal(cardHistory.pendingReview.rows[0].sourcePluggyId, "posted-purchase");
  assert.equal(cardHistory.lastResult.windowAnchorAt, "2026-01-01T00:00:00.000Z");
});

const cardRule = {
  id: "rule",
  scope: "card",
  operator: "exact",
  pattern: "Coffee shop",
  normalizedPattern: "coffee shop",
  enabled: true,
  description: "Breakfast",
  merchantId: "coffee-merchant",
  merchantName: "Coffeehouse",
  categoryId: "coffee-category",
  categoryName: "Food",
  categoryKind: "DESPESA",
  tagIds: [],
};

test("card rules enrich new purchases while preserving preview identity and explicit matches", async () => {
  const today = pluggyToday();
  const row = (externalId) => ({ externalId, date: today, description: "Coffee shop", amountCents: 1_200 });
  const matchId = "existing";
  const { links, ruleReads, cardExpenses, cardIdentities } = fixture({
    importRules: [cardRule],
    cardCandidates: [
      {
        id: matchId,
        description: "My wording",
        date: new Date(today),
        amount: { toNumber: () => 12 },
        pluggyTransaction: null,
      },
    ],
  });
  const card = links[0];
  card.bankAccountId = null;
  card.creditCardId = "local-card";
  card.pendingReview = { kind: "card", rows: [row("new"), row("match")] };
  const preview = await loadPluggyCardReview("main");
  assert.ok(preview.ok);
  assert.equal(preview.data.rows[0].description, "Coffee shop");
  assert.equal(preview.data.rows[0].version, cardReviewVersion(row("new")));
  assert.deepEqual(preview.data.rows[0].importDefaults, {
    description: "Breakfast",
    merchant: "Coffeehouse",
    category: "Food",
  });
  const summary = await savePluggyCardReview("main", [
    { externalId: "new", version: preview.data.rows[0].version, action: "import" },
    { externalId: "match", version: preview.data.rows[1].version, action: "match", expenseId: matchId },
  ]);
  assert.deepEqual(summary, { ok: true, data: { added: 1, alreadyPresent: 1, review: 0 } });
  assert.deepEqual(ruleReads, ["preview", "transaction"]);
  assert.equal(cardExpenses.length, 1);
  assert.equal(cardExpenses[0].description, "Breakfast");
  assert.equal(cardExpenses[0].merchantId, "coffee-merchant");
  assert.equal(cardExpenses[0].categoryId, "coffee-category");
  assert.equal(cardIdentities[0].externalId, "new");
  assert.equal(cardIdentities[1].cardExpenseId, matchId);
});

test("an eligible automatic card creation uses the same rule without rewriting the provider identity", async () => {
  const today = pluggyToday();
  const providerRows = [
    {
      id: "new-posting",
      date: today,
      description: "Coffee shop",
      amount: 12,
      type: "DEBIT",
      status: "POSTED",
      creditCardMetadata: { paymentType: "SINGLE" },
    },
  ];
  const { links, ruleReads, cardExpenses, cardIdentities } = fixture({ providerRows, importRules: [cardRule] });
  const card = links[0];
  card.bankAccountId = null;
  card.creditCardId = "local-card";
  card.importMode = "automatic";
  card.pendingReview = { kind: "card", initialReviewed: "2025-01-01", rows: [] };
  assert.deepEqual(await syncPluggyLink("main"), { ok: true, data: { added: 1, alreadyPresent: 0, review: 0 } });
  assert.deepEqual(ruleReads, ["transaction"]);
  assert.equal(cardExpenses[0].description, cardRule.description);
  assert.equal(cardExpenses[0].categoryId, cardRule.categoryId);
  assert.equal(cardIdentities[0].externalId, "pluggy:new-posting");
});

test("review mode holds fetched bank entries and a concurrent change to consult aborts ledger processing", async () => {
  const review = fixture();
  review.links[0].importMode = "review";
  assert.equal((await syncPluggyLink("main")).data.added, 0);
  assert.deepEqual(review.stageFlags, [{ stageOnly: true, holdFetchedForReview: true, holdPreviousForReview: true }]);
  const changed = fixture({
    beforeTransactions: (links) => {
      links[0].importMode = "consult";
    },
  });
  assert.deepEqual(await syncPluggyLink("main"), { ok: false, error: "modeChanged" });
  assert.deepEqual(changed.applied, []);
  assert.equal(changed.links[0].lastError, undefined);
});

test("historical review validates the current preview, rejects consult and initial links, and retains the routine cursor", async () => {
  const today = pluggyToday();
  const range = { firstDay: today, lastDay: today };
  const input = { id: "main", fromDay: today, toDay: today };
  const rows = [
    { externalId: "earlier", id: "earlier", date: today, description: "Historical", detail: null, amountCents: 100 },
  ];
  const rejected = fixture({ providerRows: rows });
  rejected.links[0].importMode = "consult";
  assert.deepEqual(await stagePluggyCoverageRange(input), { ok: false, error: "consultOnly" });
  assert.deepEqual(await stagePluggyCoverageRange({ ...input, id: "review" }), {
    ok: false,
    error: "initialHistoryRequired",
  });
  assert.deepEqual(rejected.requests, []);
  rejected.links[0].importMode = "review";
  assert.deepEqual(await stagePluggyHistoryPreview({ ...input, digest: "a".repeat(43) }), {
    ok: false,
    error: "historyChanged",
  });
  assert.deepEqual(rejected.applied, []);

  const accepted = fixture({ providerRows: rows });
  const link = accepted.links[0];
  const anchor = "2025-07-01T00:00:00.000Z";
  link.lastSyncedAt = new Date(anchor);
  const digest = pluggyHistoryDigest(link, range, pluggyHistoryRows(link, rows, range));
  assert.deepEqual(await stagePluggyHistoryPreview({ ...input, digest }), {
    ok: true,
    data: { added: 0, review: 1, alreadyPresent: 0, coverageConfirmed: true },
  });
  assert.deepEqual(accepted.stageFlags, [
    { stageOnly: true, holdFetchedForReview: true, holdPreviousForReview: false },
  ]);
  assert.equal(link.lastSyncedAt.toISOString(), anchor);
  assert.equal(link.lastResult.windowAnchorAt, anchor);

  const partial = fixture({ providerStatus: "OUTDATED", providerRows: rows });
  assert.deepEqual(await stagePluggyHistoryPreview({ ...input, digest }), { ok: false, error: "historyPartial" });
  assert.deepEqual(partial.applied, []);
  assert.ok(!partial.requests.includes("provider-main"));
});
