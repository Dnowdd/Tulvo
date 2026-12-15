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
  entryPoints: [fileURLToPath(new URL("../lib/actions/pluggy-sync.ts", import.meta.url))],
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
const { syncPluggyConnectionBatch } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const itemId = "11000000-0000-4000-8000-000000000001";
const otherItemId = "11000000-0000-4000-8000-000000000002";
const foreignItemId = "11000000-0000-4000-8000-000000000003";
const userId = "owner";

function fixture({ providerStatus = "UPDATED" } = {}) {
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
  }));
  const pending = [{ date: "2025-01-01", amountCents: 1, description: "Review", detail: null, externalId: "review" }];
  links[2].pendingReview = { kind: "bank", initial: true, rows: pending };
  const runs = [];
  const requests = [];
  const applied = [];
  const claims = [];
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
        return select(where).find(({ id, lastAttemptAt }) => id === where.id && lastAttemptAt === where.lastAttemptAt);
      },
      updateMany({ where, data }) {
        if (!where.AND) {
          const link = this.findFirst({ where });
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
        assert.equal(where.lastAttemptAt, link.lastAttemptAt);
        Object.assign(link, data);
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
    $transaction: (fn) => fn(prisma),
  };
  globalThis.batchFixture = {
    user: { id: userId },
    prisma,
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
        type: "BANK",
      }));
    },
    async transactions(key, id) {
      assert.equal(key, "test-only");
      requests.push(id);
      if (failed.has(id)) throw new Error("simulated provider timeout");
      return [];
    },
    apply({ user, accountId }) {
      assert.equal(user.id, userId);
      applied.push(accountId);
      return { blocked: false, rows: [], entries: [], added: 1, alreadyPresent: 1 };
    },
    revalidate: (...params) => revalidations.push(params),
  };
  return { links, runs, requests, claims, applied, failed, revalidations };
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
