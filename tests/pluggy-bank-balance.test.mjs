import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/bank-balance.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const { compareBankBalance, latestBankBalance, providerBankBalance, readBankBalanceSnapshot } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const now = new Date("2026-12-14T15:00:00.000Z");
const account = {
  type: "BANK",
  currencyCode: "BRL",
  balance: 100,
  bankData: { closingBalance: 110 },
  updatedAt: "2026-12-14T10:00:00-03:00",
};
const snapshot = providerBankBalance(account, now);
const local = { cents: 9000, day: "2026-12-14" };

function pending(externalId, amountCents, date = "2026-12-14") {
  return { externalId, amountCents, date, description: "QA", detail: null };
}

function comparison(options = {}) {
  return compareBankBalance({
    snapshot,
    local,
    futureEntries: false,
    pending: [],
    ...options,
  });
}

test("compares available BRL separately from the provider accounting balance and preserves zero", () => {
  assert.deepEqual(snapshot, {
    availableCents: 10000,
    accountingCents: 11000,
    updatedAt: "2026-12-14T13:00:00.000Z",
  });
  assert.equal(comparison().bank.day, "2026-12-14");
  assert.equal(comparison().differenceCents, 1000);
  assert.equal(comparison().basis, "available");
  assert.equal(comparison({ snapshot: providerBankBalance({ ...account, balance: 0 }, now) }).differenceCents, -9000);
  assert.equal(providerBankBalance({ ...account, balance: -25.25 }, now).availableCents, -2525);
  assert.equal(providerBankBalance({ ...account, currencyCode: "USD" }, now), null);
  assert.equal(providerBankBalance({ ...account, type: "CREDIT" }, now), null);
  assert.equal(
    comparison({ snapshot: providerBankBalance({ ...account, balance: NaN }, now) }).status,
    "no_bank_balance",
  );
});

test("does not compare unmatched São Paulo dates, missing timestamps or a local balance with future entries", () => {
  const priorDayUtc = providerBankBalance({ ...account, updatedAt: "2026-12-14T02:59:00Z" }, now);
  const priorDay = comparison({ snapshot: priorDayUtc, pending: [pending("deposit", 1000)] });
  assert.equal(priorDay.bank.day, "2026-12-13");
  assert.equal(priorDay.status, "different_dates");
  assert.equal(priorDay.differenceCents, null);
  assert.equal(priorDay.scenario, null);

  for (const updatedAt of [null, "2026-12-14", "2026-12-14T10:00:00", "2026-12-14T15:30:00Z", "2026-02-30T10:00:00Z"]) {
    const unknown = comparison({ snapshot: providerBankBalance({ ...account, updatedAt }, now) });
    assert.equal(unknown.bank.availableCents, 10000);
    assert.equal(unknown.status, "unknown_date");
    assert.equal(unknown.differenceCents, null);
  }
  const future = comparison({ futureEntries: true, pending: [pending("deposit", 1000)] });
  assert.equal(future.status, "local_future_entries");
  assert.equal(future.differenceCents, null);
  assert.equal(future.scenario, null);
});

test("preserves the latest available-balance observation through incomplete or outdated responses", () => {
  const older = providerBankBalance({ ...account, updatedAt: "2026-12-13T16:00:00Z", balance: 50 }, now);
  const undated = providerBankBalance({ ...account, updatedAt: undefined, balance: 90 }, now);
  const accountingOnly = providerBankBalance(
    { ...account, updatedAt: "2026-12-14T14:00:00Z", balance: undefined },
    now,
  );
  assert.deepEqual(latestBankBalance(snapshot, older), snapshot);
  assert.deepEqual(latestBankBalance(snapshot, undated), snapshot);
  assert.deepEqual(latestBankBalance(snapshot, accountingOnly), snapshot);
  assert.deepEqual(latestBankBalance(snapshot, null), snapshot);
  assert.deepEqual(latestBankBalance(older, snapshot), snapshot);
  assert.deepEqual(readBankBalanceSnapshot(JSON.parse(JSON.stringify(snapshot)), now), snapshot);
  assert.equal(readBankBalanceSnapshot({ availableCents: Number.MAX_SAFE_INTEGER }, now), null);
});

test("projects only unique signed pending transactions at or before the reference day", () => {
  const result = comparison({
    pending: [
      pending("deposit", 1000),
      pending("withdrawal", -300),
      pending("withdrawal", -300),
      pending("future", 150, "2026-12-15"),
      pending("bad", 180, "2026-02-30"),
    ],
  });
  assert.equal(result.differenceCents, 1000);
  assert.deepEqual(result.scenario, { count: 2, netCents: 700, remainingCents: 300, direction: "helps" });
  assert.deepEqual(comparison({ pending: [pending("withdrawal", -500)] }).scenario, {
    count: 1,
    netCents: -500,
    remainingCents: 1500,
    direction: "worsens",
  });
  assert.equal(
    comparison({ pending: [pending("deposit", 1000), pending("withdrawal", -1000)] }).scenario.direction,
    "neutral",
  );
  assert.equal(comparison({ pending: [pending("id", 1000), pending("id", -500)] }).scenario, null);
});
