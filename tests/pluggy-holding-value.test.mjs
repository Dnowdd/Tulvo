import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/holding-value.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const { effectiveHoldingValue } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);
const decimal = (value) => ({ toNumber: () => value });
const scope = { clientId: "owner-client", itemIds: ["item"] };
const link = {
  clientId: scope.clientId,
  itemId: "item",
  useBankValue: true,
  bankValue: decimal(1_400),
  bankDay: new Date("2026-12-14"),
  bankObservedAt: new Date("2026-12-14T15:00:00Z"),
};
const holding = { currentValue: decimal(1_000), investmentLink: link };

test("counts only the opted-in bank value while preserving the manual holding and treating verified zero as a value", () => {
  assert.deepEqual(effectiveHoldingValue(holding, scope), { value: 1_400, manualValue: 1_000, valueSource: "bank" });
  assert.deepEqual(effectiveHoldingValue({ ...holding, investmentLink: { ...link, bankValue: decimal(0) } }, scope), {
    value: 0,
    manualValue: 1_000,
    valueSource: "bank",
  });
});

test("falls back to the manual value when preference, scope, date, or verified value is absent", () => {
  const expected = { value: 1_000, manualValue: 1_000, valueSource: "local" };
  const cases = [
    [holding, null],
    [holding, { ...scope, itemIds: [] }],
    [holding, { ...scope, clientId: "changed-client" }],
    ...[
      { useBankValue: false },
      { bankValue: null },
      { bankValue: decimal(-1) },
      { bankDay: null },
      { bankObservedAt: null },
    ].map((change) => [{ ...holding, investmentLink: { ...link, ...change } }, scope]),
  ];
  for (const [row, connection] of cases) assert.deepEqual(effectiveHoldingValue(row, connection), expected);
});
