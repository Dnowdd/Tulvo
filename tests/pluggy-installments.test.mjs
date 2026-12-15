import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/installments.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const { buildPluggyInstallments } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const now = new Date("2026-12-15T12:00:00.000Z");
const bills = [
  { id: "oct", dueDate: "2026-10-12" },
  { id: "nov", dueDate: "2026-11-12" },
  { id: "dec", dueDate: "2026-12-12" },
];

function line(number, billId, options = {}) {
  const { purchaseDay = "2026-10-20", total = 4, amountCents = 1250, id = "purchase" } = options;
  return {
    billId,
    externalId: `${id}-${number}`,
    sourcePluggyId: `${id}-${number}`,
    date: "2026-11-02",
    billPostDate: null,
    description: `Câmera parcela ${number}/${total}`,
    kind: "purchase",
    amountCents,
    installment: { number, total, purchaseDay },
  };
}

const evidence = (rows, unbilledInstallments = [], complete = true) => ({
  bills,
  rows,
  unbilledInstallments,
  complete,
  collectedAt: now.toISOString(),
});

test("uses the installment order in consecutive closing cycles, keeping rounded amounts and future projections", () => {
  const result = buildPluggyInstallments(evidence([line(2, "dec"), line(1, "nov", { amountCents: 1251 })]), now);
  assert.equal(result.status, "complete");
  const [group] = result.groups;
  assert.equal(result.groups.length, 1);
  assert.equal(group.description, "Câmera");
  assert.deepEqual(
    group.observed.map(({ number, amountCents }) => [number, amountCents]),
    [
      [1, 1251],
      [2, 1250],
    ],
  );
  assert.deepEqual(group.projected, [
    { number: 3, amountCents: 1250, dueMonth: "2027-01" },
    { number: 4, amountCents: 1250, dueMonth: "2027-02" },
  ]);
});

test("does not merge or forecast indistinguishable duplicated purchases", () => {
  const result = buildPluggyInstallments(
    evidence([line(1, "nov"), line(1, "nov", { id: "another" }), line(2, "dec")]),
    now,
  );
  assert.equal(result.groups.length, 3);
  assert.ok(result.groups.every(({ confidence, projected }) => confidence === "ambiguous" && !projected.length));
});

test("keeps posted installments without a bill apart from forecasts and uses no future projection on partial coverage", () => {
  const rows = [line(1, "nov"), line(2, "dec")];
  const unbilled = [line(3, null)];
  const latest = buildPluggyInstallments(evidence(rows, unbilled), now);
  assert.deepEqual(latest.groups[0].unbilled, [{ number: 3, amountCents: 1250, day: "2026-11-02" }]);
  assert.deepEqual(
    latest.groups[0].projected.map(({ number }) => number),
    [4],
  );
  const partial = buildPluggyInstallments(evidence(rows, unbilled, false), now);
  assert.equal(partial.status, "partial");
  assert.deepEqual(partial.groups[0].projected, []);
});

test("requires multiple consistent months for unknown-date grouping and omits estimates before the current São Paulo month", () => {
  const unknown = { purchaseDay: null };
  const result = buildPluggyInstallments(
    evidence([line(1, "oct", unknown), line(2, "nov", unknown)]),
    new Date("2027-01-01T04:00:00Z"),
  );
  assert.equal(result.groups[0].confidence, "billingPattern");
  assert.deepEqual(
    result.groups[0].projected.map(({ number }) => number),
    [4],
  );
  assert.equal(
    buildPluggyInstallments({ ...evidence([]), unbilledInstallments: undefined }, now).status,
    "unavailable",
  );
  assert.equal(buildPluggyInstallments(evidence([line(1, "oct", unknown)]), now).groups[0].projected.length, 0);
});
