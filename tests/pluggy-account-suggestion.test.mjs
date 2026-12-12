import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/account-suggestion.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const { suggestPluggyDestination } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

test("suggests the named bank account with the matching balance", () => {
  const matches = suggestPluggyDestination({ name: "Itaú Conta Corrente", balance: 1300 }, [
    { id: "a", name: "Salário", detail: "Itau", balance: 1295 },
    { id: "b", name: "Reserva", detail: "Itaú", balance: 8000 },
    { id: "c", name: "Conta principal", detail: "Inter", balance: 1300 },
  ]);
  assert.equal(matches.destination.id, "a");
  assert.equal(matches.nameMatch, true);
  assert.equal(matches.closeBalance, true);
});

test("suggests a single nearby balance when the provider gives a generic name", () => {
  const match = suggestPluggyDestination({ name: "Conta corrente", balance: 820 }, [
    { id: "a", name: "Salário", balance: 825 },
    { id: "b", name: "Reserva", balance: 2000 },
  ]);
  assert.equal(match.destination.id, "a");
  assert.equal(match.nameMatch, false);
});

test("leaves tied, empty or opposite-sign balance matches undecided", () => {
  assert.equal(
    suggestPluggyDestination({ name: "Checking account", balance: 500 }, [
      { id: "a", name: "Salário", balance: 499 },
      { id: "b", name: "Reserva", balance: 500 },
    ]),
    null,
  );
  assert.equal(
    suggestPluggyDestination({ name: "Conta digital", balance: 0 }, [{ id: "a", name: "Conta digital", balance: 0 }]),
    null,
  );
  assert.equal(
    suggestPluggyDestination({ name: "Conta corrente", balance: -500 }, [{ id: "a", name: "Salário", balance: 500 }]),
    null,
  );
});
