import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../lib/pluggy/savings.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const { createSavingsLinksView, createSavingsView, readReservedEntries, readSavingsInvestment } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

test("separates a savings goal from other reserved balances and keeps amounts in BRL", () => {
  const entries = readReservedEntries(
    {
      id: "account",
      name: "Conta 123456789",
      currencyCode: "BRL",
      bankData: {
        reservedBalances: [
          {
            name: "Caixinha de férias",
            availableAmounts: [
              { amount: 1000.04 },
              { amount: 20.13, currencyCode: "BRL" },
              { amount: 50, currencyCode: "USD" },
            ],
          },
          { name: "Bloqueio", availableAmounts: [{ amount: 0 }] },
        ],
      },
    },
    "item",
  );

  assert.deepEqual(
    entries.map(({ name, balance, kind }) => [name, balance, kind]),
    [
      ["Caixinha de férias", 1020.17, "goal"],
      ["Bloqueio", 0, "reserve"],
    ],
  );
  assert.equal(entries[0].sourceName, "Conta ••••");
});

test("keeps authorized investment links across refreshes and shows current reported balances only", () => {
  const checkedAt = "2026-12-12T12:00:00Z";
  const entry = {
    id: "item:investment",
    name: "CDB",
    sourceName: null,
    balance: 0,
    kind: "fixedIncome",
  };
  const item = {
    itemId: "item",
    checkedAt,
    investments: { fetchedAt: checkedAt, entries: [entry] },
    reserves: null,
  };
  const link = {
    itemId: "item",
    investmentId: entry.id,
    investmentName: "CDB anterior",
    cofrinhoId: "cofrinho",
    cofrinho: { name: "Emergência" },
  };
  const removed = { ...link, itemId: "removed", investmentId: "removed:investment" };
  assert.deepEqual(createSavingsLinksView([item], ["item"], [link, removed]), {
    linkableInvestments: [entry.id],
    links: [
      {
        investmentId: entry.id,
        investmentName: "CDB",
        cofrinhoId: "cofrinho",
        cofrinhoName: "Emergência",
        balance: 0,
      },
    ],
  });

  for (const investments of [
    { fetchedAt: "2026-12-11T12:00:00Z", entries: [entry] },
    { fetchedAt: checkedAt, entries: [] },
    null,
  ]) {
    const projected = createSavingsLinksView([{ ...item, investments }], ["item"], [link]);
    assert.deepEqual(projected.linkableInvestments, []);
    assert.equal(projected.links[0].cofrinhoId, "cofrinho");
    assert.equal(projected.links[0].balance, null);
  }
});

test("identifies a named savings investment and classifies generic fixed income separately", () => {
  const investment = {
    id: "investment",
    itemId: "item",
    currencyCode: "BRL",
    name: "Caixinha emergência",
    balance: 213.11,
    type: "FIXED_INCOME",
    subtype: "CDB",
    status: "ACTIVE",
  };
  assert.equal(readSavingsInvestment(investment, "item")?.kind, "goal");
  assert.equal(readSavingsInvestment({ ...investment, name: "CDB pós-fixado" }, "item")?.kind, "fixedIncome");
  assert.equal(readSavingsInvestment({ ...investment, status: "TOTAL_WITHDRAWAL" }, "item"), null);
  assert.equal(readSavingsInvestment(investment, "other-item"), null);
});

test("limits cached savings to authorized items and retains older sections on a partial response", () => {
  const checkedAt = new Date("2026-12-12T12:00:00Z");
  const reserve = { id: "reserve", name: "Reserva", sourceName: null, balance: 10.5, kind: "reserve" };
  const investment = { ...reserve, id: "investment", kind: "fixedIncome" };
  const settings = {
    clientId: "client",
    itemIds: ["allowed"],
    savingsCheckedAt: checkedAt,
    savingsSnapshot: {
      clientId: "client",
      items: [
        {
          itemId: "allowed",
          checkedAt: checkedAt.toISOString(),
          reserves: { fetchedAt: "2026-12-12T12:00:01Z", entries: [reserve] },
          investments: { fetchedAt: "2026-12-11T12:00:01Z", entries: [investment] },
        },
        {
          itemId: "removed",
          checkedAt: checkedAt.toISOString(),
          reserves: { fetchedAt: "2026-12-12T12:00:01Z", entries: [reserve] },
        },
      ],
    },
  };
  assert.deepEqual(createSavingsView(settings), {
    configured: true,
    checkedAt: checkedAt.toISOString(),
    incomplete: true,
    sourceStatus: { reserves: "reported", investments: "failed" },
    reserves: [reserve],
    investments: [investment],
  });
  assert.equal(createSavingsView({ ...settings, clientId: "new-client" }).reserves.length, 0);
  const emptyReserveCheck = {
    ...settings.savingsSnapshot.items[0],
    reserves: { fetchedAt: checkedAt.toISOString(), entries: [] },
  };
  assert.deepEqual(
    createSavingsView({
      ...settings,
      savingsSnapshot: { ...settings.savingsSnapshot, items: [emptyReserveCheck] },
    }).sourceStatus,
    { reserves: "empty", investments: "failed" },
  );
  const earlierCheck = {
    ...settings.savingsSnapshot.items[0],
    checkedAt: "2026-12-11T12:00:00Z",
  };
  assert.equal(
    createSavingsView({
      ...settings,
      itemIds: ["allowed", "not-checked"],
      savingsSnapshot: { ...settings.savingsSnapshot, items: [earlierCheck] },
    }).incomplete,
    false,
  );
});
