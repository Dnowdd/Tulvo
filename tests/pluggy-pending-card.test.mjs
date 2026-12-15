import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  stdin: {
    contents:
      'export * from "./lib/pluggy/pending-card"; export { pluggyInvoiceCache } from "./lib/pluggy/invoice-evidence";',
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
  },
  bundle: true,
  platform: "node",
  write: false,
  format: "esm",
});
const { buildPendingCard, mergePendingCardHistory, pluggyInvoiceCache } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const scope = { itemId: "item", providerAccountId: "source" };
function authorization(id, overrides) {
  return {
    externalId: `pluggy:${id}`,
    sourcePluggyId: id,
    date: "2026-12-10",
    description: "Example shop",
    amountCents: 950,
    ...overrides,
  };
}
function evidence(day, rows, posted = [], complete = true, billed = []) {
  return {
    collectedAt: `${day}T18:00:00Z`,
    rows: billed,
    bills: billed.length
      ? [
          {
            id: "invoice",
            dueDate: "2026-12-26",
            closingDate: "2026-12-16",
            totalCents: 950,
            minimumPaymentCents: null,
            payments: null,
            charges: null,
          },
        ]
      : [],
    complete,
    pending: { rows, posted, complete },
  };
}
function remember(next, previous = null, link = scope) {
  return {
    ...pluggyInvoiceCache(link, next),
    authorizationHistory: mergePendingCardHistory(next, previous, link),
  };
}
function render(next, snapshot) {
  return buildPendingCard(next, snapshot, new Date(next.collectedAt)).rows;
}

test("stable identity confirms a changed amount and adds the bill association on a later collection", () => {
  const pending = authorization("pending", { externalId: "provider:stable" });
  const posted = authorization("posted", { externalId: "provider:stable", amountCents: 975, date: "2026-12-11" });
  const first = remember(evidence("2026-12-10", [pending]));
  const next = evidence("2026-12-11", [], [posted], false);
  const second = remember(next, first);
  assert.equal(render(next, second)[0].status, "confirmed");
  assert.deepEqual(render(next, second)[0].posted, {
    amountCents: 975,
    billId: null,
    day: "2026-12-11",
    description: "Example shop",
  });

  const billed = { ...posted, billId: "invoice", billPostDate: null, kind: "purchase" };
  const third = evidence("2026-12-12", [], [posted], true, [billed]);
  const thirdCache = remember(third, second);
  assert.equal(render(third, thirdCache)[0].posted.billId, "invoice");
  assert.equal(render(third, thirdCache)[0].status, "confirmed");
});

test("a unique name and amount match is only probable and requires complete data and a missing pending row", () => {
  const pending = authorization("pending");
  const posted = authorization("different", { date: "2026-12-11", description: "Éxample SHOP" });
  const first = remember(evidence("2026-12-10", [pending]));
  const next = evidence("2026-12-11", [], [posted]);
  const cache = remember(next, first);
  assert.equal(render(next, cache)[0].status, "possible");
  const partial = evidence("2026-12-12", [], [], false);
  assert.equal(render(partial, remember(partial, cache))[0].status, "possible");
  const pendingStillPresent = evidence("2026-12-11", [pending], [posted]);
  assert.equal(render(pendingStillPresent, remember(pendingStillPresent, first))[0].status, "pending");
  assert.equal(render(partial, remember(partial, first))[0].status, "unverified");
});

test("ambiguous posted purchases stay unverified, old observations expire and scope changes discard history", () => {
  const pending = authorization("pending");
  const first = remember(evidence("2026-12-10", [pending]));
  const next = evidence("2026-12-11", [], [authorization("a"), authorization("b")]);
  assert.equal(render(next, remember(next, first))[0].status, "unverified");
  const late = evidence("2027-01-26", []);
  assert.deepEqual(render(late, remember(late, first)), []);
  assert.deepEqual(render(next, remember(next, first, { ...scope, providerAccountId: "changed" })), []);
});

test("still-active authorizations remain visible when the bank reports them beyond 45 days", () => {
  const next = evidence("2027-01-26", [authorization("old")]);
  assert.deepEqual(
    render(next, remember(next)).map(({ day, status }) => [day, status]),
    [["2026-12-10", "pending"]],
  );
});
