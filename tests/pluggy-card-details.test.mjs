import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/card-details.ts", import.meta.url))],
  external: ["server-only"],
  bundle: true,
  write: false,
  format: "esm",
});
const { loadPluggyCardSnapshot, readPluggyCardSnapshot } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text.replaceAll('import "server-only";', "")).toString("base64")}`
);

const listed = {
  id: "card-1",
  type: "CREDIT",
  subtype: "CREDIT_CARD",
  updatedAt: "2026-12-10T19:00:00Z",
};

const metadata = {
  ...listed,
  creditData: {
    brand: "VISA",
    creditLimit: 4000,
    availableCreditLimit: 0,
    balanceCloseDate: "2026-12-10T00:00:00-03:00",
    balanceDueDate: "2026-12-18T00:00:00Z",
  },
};

function bill(id, dueDate, currencyCode = "BRL", valueType = "FULL_PAYMENT") {
  return {
    id,
    dueDate,
    totalAmount: 80,
    totalAmountCurrencyCode: currencyCode,
    minimumPaymentAmount: 0,
    payments: [{ valueType, currencyCode, amount: valueType === "MINIMUM_PAYMENT" ? 15 : 80, extra: "unused" }],
  };
}

test("reads credit metadata and paginated bank bills without retaining payment details", async (t) => {
  const pages = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input);
    assert.equal(url.host, "api.pluggy.ai");
    assert.equal(init.headers["X-API-KEY"], "test");
    assert.equal(init.cache, "no-store");
    if (url.pathname === "/accounts/card-1") return Response.json(metadata);
    assert.equal(url.pathname, "/bills");
    assert.equal(url.searchParams.get("accountId"), listed.id);
    const page = Number(url.searchParams.get("page"));
    pages.push(page);
    const results =
      page === 1
        ? [bill("older", "2026-10-18", "BRL", "MINIMUM_PAYMENT"), bill("foreign", "2026-12-18", "USD")]
        : [bill("recent", "2026-12-18"), bill("invalid", "2026-02-30")];
    return Response.json({ page, totalPages: 2, results });
  });

  const snapshot = await loadPluggyCardSnapshot("test", listed);
  assert.deepEqual(pages, [1, 2]);
  assert.deepEqual(snapshot.account, {
    status: "available",
    updatedAt: "2026-12-10T19:00:00.000Z",
    data: {
      network: "VISA",
      creditLimit: 4000,
      availableCreditLimit: 0,
      closingDate: "2026-12-10",
      dueDate: "2026-12-18",
    },
  });
  assert.deepEqual(snapshot.bills.data, [
    { id: "recent", dueDate: "2026-12-18", closingDate: null, total: 80, minimumPayment: 0, payment: "full" },
    { id: "older", dueDate: "2026-10-18", closingDate: null, total: 80, minimumPayment: 0, payment: "minimum" },
  ]);
  assert.deepEqual(readPluggyCardSnapshot(JSON.parse(JSON.stringify(snapshot))), snapshot);
});

test("refreshes available card fields and retains prior bills when a later page fails", async (t) => {
  let failSecondPage = false;
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(input);
    assert.equal(url.pathname, "/bills");
    const page = Number(url.searchParams.get("page"));
    if (failSecondPage) {
      if (page === 1) return Response.json({ page, totalPages: 2, results: [bill("discard", "2026-12-15")] });
      return new Response(null, { status: 503 });
    }
    return Response.json({ page, totalPages: 1, results: [bill("preserved", "2026-12-18")] });
  });
  const old = await loadPluggyCardSnapshot("test", metadata);
  failSecondPage = true;
  const refreshed = await loadPluggyCardSnapshot(
    "test",
    {
      ...metadata,
      creditData: { ...metadata.creditData, availableCreditLimit: 50 },
    },
    old,
  );
  assert.equal(refreshed.account.data.availableCreditLimit, 50);
  assert.equal(refreshed.bills.status, "error");
  assert.deepEqual(refreshed.bills.data, old.bills.data);
  assert.equal(refreshed.bills.updatedAt, old.bills.updatedAt);
});

test("presents a card even when the bank does not share credit details or bills", async (t) => {
  t.mock.method(globalThis, "fetch", async (input) =>
    new URL(input).pathname === "/bills"
      ? new Response(null, { status: 404 })
      : Response.json({ ...listed, creditData: {} }),
  );
  const snapshot = await loadPluggyCardSnapshot("test", listed);
  assert.equal(snapshot.account.status, "unavailable");
  assert.equal(snapshot.bills.status, "unavailable");
  assert.equal(snapshot.bills.data, null);
  assert.equal(readPluggyCardSnapshot(null), null);
});
