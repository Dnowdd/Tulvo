import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/connections-provider.ts", import.meta.url))],
  bundle: true,
  external: ["server-only"],
  write: false,
  format: "esm",
});
const { fetchPluggyConnectionReports } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text.replaceAll('import "server-only";', "")).toString("base64")}`
);

const itemId = "52a81f3a-5283-4e19-9d5b-15409b80b60b";
const itemPath = `/items/${itemId}`;

function account(overrides = {}) {
  return {
    id: "qa-account",
    itemId,
    type: "BANK",
    subtype: "CHECKING_ACCOUNT",
    name: "Synthetic account",
    currencyCode: "BRL",
    number: "private-account-number",
    owner: "private-person",
    taxNumber: "private-document",
    balance: 20,
    ...overrides,
  };
}

function page(results, page = 1, totalPages = 1, total = results.length) {
  return Response.json({ results, page, totalPages, total });
}

test("fetches only owned item endpoints and obtains all declared resource and account pages", async (t) => {
  const pages = new Map();
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input);
    assert.equal(url.origin, "https://api.pluggy.ai");
    assert.equal(init.headers["X-API-KEY"], "fixture-key");
    assert.equal(init.cache, "no-store");
    assert.equal(init.method, undefined);
    if (url.pathname === itemPath) return Response.json({ id: itemId, status: "UPDATED" });

    assert.equal(url.searchParams.get("pageSize"), "500");
    const number = Number(url.searchParams.get("page"));
    pages.set(url.pathname, [...(pages.get(url.pathname) ?? []), number]);
    if (url.pathname === "/accounts") {
      assert.equal(url.searchParams.get("itemId"), itemId);
      return page([account({ id: `account-${number}` })], number, 2, 2);
    }
    assert.equal(url.pathname, `${itemPath}/resources`);
    return page([{ resourceId: `source-${number}`, type: "ACCOUNT", status: "AVAILABLE" }], number, 2, 2);
  });
  const report = await fetchPluggyConnectionReports("fixture-key", itemId);
  assert.equal(report.item.status, "fulfilled");
  assert.deepEqual(pages.get("/accounts"), [1, 2]);
  assert.deepEqual(pages.get(`${itemPath}/resources`), [1, 2]);
  assert.deepEqual(
    report.accounts.value.map(({ id }) => id),
    ["account-1", "account-2"],
  );
  assert.equal(report.resources.value.length, 2);
  assert.ok(!JSON.stringify(report.accounts.value).includes("private-"));
});

test("an incomplete collection remains a failed endpoint rather than a verified empty result", async (t) => {
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(input);
    if (url.pathname === itemPath) return Response.json({ id: itemId, status: "UPDATED" });
    if (url.pathname === "/accounts") return page([account()]);
    return url.searchParams.get("page") === "1"
      ? page([{ resourceId: "maybe", type: "ACCOUNT", status: "AVAILABLE" }], 1, 2, 2)
      : Response.json({ error: "private-provider-payload" }, { status: 502 });
  });
  const report = await fetchPluggyConnectionReports("fixture-key", itemId);
  assert.equal(report.item.status, "fulfilled");
  assert.equal(report.accounts.status, "fulfilled");
  assert.equal(report.resources.status, "rejected");
  assert.equal(report.resources.reason.code, "generic");
  assert.equal(report.resources.reason.message, "generic");
});

test("rejects foreign account rows and invalid totals without losing an independent item result", async (t) => {
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(input);
    if (url.pathname === itemPath) return Response.json({ id: itemId, status: "UPDATED" });
    if (url.pathname === "/accounts") return page([account({ itemId: "unrelated-connection" })]);
    return page([], 1, 1, 1);
  });
  const report = await fetchPluggyConnectionReports("fixture-key", itemId);
  assert.equal(report.item.status, "fulfilled");
  assert.equal(report.accounts.status, "rejected");
  assert.equal(report.resources.status, "rejected");
});
