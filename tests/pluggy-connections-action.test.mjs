import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "next/cache": "export const revalidatePath = () => undefined;",
  "next-intl/server": "export const getTranslations = async () => key => key;",
  "@/lib/prisma": `
    export const prisma = {
      pluggySettings: {
        findUnique: input => globalThis.testConnectionsScope.find(input),
        findFirst: input => globalThis.testConnectionsScope.find(input),
        updateMany: input => globalThis.testConnectionsScope.update(input),
      },
      pluggyLink: {
        updateMany: input => globalThis.testConnectionsScope.updateLink(input),
      },
      $transaction: async body => body(prisma),
    };
  `,
  "@/lib/pluggy/connection": `
    export const pluggyAllowedUser = async () => ({ id: "owner" });
    export const getPluggyConnection = () => globalThis.testConnectionsScope.authorize();
    export const pluggyFailure = async (_, fallback) => ({ ok: false, error: fallback });
    export const pluggyOff = async () => ({ ok: false, error: "off" });
  `,
  "@/lib/pluggy/connections-provider":
    "export const fetchPluggyConnectionReports = (...args) => globalThis.testConnectionsScope.fetch(...args);",
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../lib/actions/pluggy-connections.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "connections-test-stubs",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path }) =>
          Object.hasOwn(stubs, path) ? { path, namespace: "connections-test" } : null,
        );
        builder.onLoad({ filter: /.*/, namespace: "connections-test" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { loadPluggyConnections, refreshPluggyConnections } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const itemId = "52a81f3a-5283-4e19-9d5b-15409b80b60b";
const fetchedAt = "2026-12-14T13:00:00.000Z";
const fixtureSettings = {
  itemIds: [itemId],
  clientId: "fixture-client",
  clientSecretEncrypted: "fixture-ciphertext",
  connectionsSnapshot: null,
  links: [
    {
      id: "fixture-link",
      itemId,
      last4: "1234",
      lastSyncedAt: new Date(fetchedAt),
      bankAccount: { id: "local-bank", bank: "Bank local", name: "Main account" },
      creditCard: null,
    },
  ],
};

function fixture({ busy = false, changed = false, priorFailure = false, stillExpired = false } = {}) {
  const settings = structuredClone(fixtureSettings);
  const writes = [];
  const requests = [];
  const link = settings.links[0];
  link.lastAttemptAt = new Date(fetchedAt);
  link.lastResult = priorFailure ? { issue: "reconnect", windowAnchorAt: fetchedAt, added: 1, review: 1 } : null;
  const linkWrites = [];
  let attempt;
  globalThis.testConnectionsScope = {
    find({ where, select }) {
      assert.equal(where.userId, "owner");
      if (select.links) assert.equal(select.links.where.userId, "owner");
      return settings;
    },
    updateLink(input) {
      linkWrites.push(input);
      return { count: 1 };
    },
    update({ where, data }) {
      assert.equal(where.userId, "owner");
      assert.equal(where.clientId, settings.clientId);
      assert.equal(where.clientSecretEncrypted, settings.clientSecretEncrypted);
      assert.deepEqual(where.itemIds, { equals: [itemId] });
      writes.push({ where, data });
      if ("connectionsCheckedAt" in data) {
        attempt = data.connectionsCheckedAt;
        assert.equal(attempt.getTime() - where.OR[1].connectionsCheckedAt.lte.getTime(), 30_000);
        return { count: busy ? 0 : 1 };
      }
      assert.equal(where.connectionsCheckedAt, attempt);
      if (!changed) settings.connectionsSnapshot = data.connectionsSnapshot;
      return { count: changed ? 0 : 1 };
    },
    authorize() {
      requests.push("auth");
      return { clientId: settings.clientId, itemIds: settings.itemIds, apiKey: "fixture-api-key" };
    },
    fetch(apiKey, id) {
      assert.equal(apiKey, "fixture-api-key");
      assert.equal(id, itemId);
      requests.push(id);
      const fulfilled = (value) => ({ status: "fulfilled", value });
      return {
        id,
        item: fulfilled({
          id,
          connector: { name: "MeuPluggy" },
          status: "UPDATED",
          executionStatus: stillExpired ? "USER_AUTHORIZATION_EXPIRED" : "SUCCESS",
          resourcesCollectedAt: fetchedAt,
        }),
        accounts: fulfilled([{ id: "remote-sensitive-id", itemId, type: "BANK" }]),
        resources: fulfilled([{ resourceId: "remote-sensitive-resource", type: "ACCOUNT", status: "AVAILABLE" }]),
      };
    },
  };
  return { settings, writes, requests, linkWrites };
}

test("cached diagnostics load without remote requests and expose only the owner's active local links", async () => {
  const context = fixture();
  const loaded = await loadPluggyConnections();
  assert.equal(loaded.data.items[0].status, "unchecked");
  assert.equal(loaded.data.items[0].links[0].lastSyncedAt, fetchedAt);
  assert.deepEqual(context.requests, []);
  assert.deepEqual(context.writes, []);
});

test("the throttle prevents remote access and a settings race prevents snapshot publication", async () => {
  const throttled = fixture({ busy: true });
  assert.deepEqual(await refreshPluggyConnections(), { ok: false, error: "busy" });
  assert.deepEqual(throttled.requests, []);

  const changed = fixture({ changed: true });
  assert.deepEqual(await refreshPluggyConnections(), { ok: false, error: "changed" });
  assert.equal(changed.settings.connectionsSnapshot, null);
});

test("an explicit diagnosis saves product counts without remote account, resource or credential identifiers", async () => {
  const { settings, requests } = fixture();
  const result = await refreshPluggyConnections();
  assert.ok(result.ok);
  assert.deepEqual(requests, ["auth", itemId]);
  assert.equal(result.data.items[0].institution, "Bank local");
  assert.equal(result.data.items[0].products.find(({ kind }) => kind === "bank").count, 1);
  const stored = JSON.stringify(settings.connectionsSnapshot);
  assert.ok(!stored.includes("remote-sensitive-"));
  assert.ok(!stored.includes("fixture-ciphertext"));
  assert.ok(!stored.includes("fixture-api-key"));
});

test("verified authorization releases the backoff while retaining reconciliation state", async () => {
  const expired = fixture({ priorFailure: true, stillExpired: true });
  assert.equal((await refreshPluggyConnections()).data.items[0].status, "reconnect");
  assert.deepEqual(expired.linkWrites, []);

  const renewed = fixture({ priorFailure: true });
  assert.equal((await refreshPluggyConnections()).data.items[0].status, "ready");
  assert.deepEqual(renewed.linkWrites, [
    {
      where: {
        id: "fixture-link",
        userId: "owner",
        itemId,
        lastAttemptAt: new Date(fetchedAt),
        lastResult: { path: ["issue"], equals: "reconnect" },
        syncRuns: { none: { status: "running", startedAt: new Date(fetchedAt) } },
      },
      data: {
        lastError: null,
        lastAttemptAt: null,
        lastResult: { issue: null, windowAnchorAt: fetchedAt, added: 1, review: 1 },
      },
    },
  ]);
});
