import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  stdin: {
    contents: `
      export { syncBankLedger, parsePluggyBankRows } from "./lib/pluggy/sync-bank";
      export { matchStatementRows } from "./lib/statement-match";
      export { bankCandidateUses, shiftedBankDayMatches } from "./lib/pluggy/bank-reconciliation";
      export { MAX_STATEMENT_ROWS } from "./lib/statement-import-types";
      export { requestedPluggySyncRange } from "./lib/pluggy/sync-range";
    `,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
  },
  platform: "node",
  external: ["server-only"],
  bundle: true,
  write: false,
  format: "esm",
});
const {
  syncBankLedger,
  parsePluggyBankRows,
  matchStatementRows,
  bankCandidateUses,
  shiftedBankDayMatches,
  MAX_STATEMENT_ROWS,
  requestedPluggySyncRange,
} = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text.replace('import "server-only";', "")).toString("base64")}`
);

function bankFixture(ledger = []) {
  const identities = [];
  const entries = [];
  let balanceChanges = 0;
  const tx = {
    bankAccount: {
      findFirst: async () => ({ balance: { toNumber: () => 100 } }),
      update: async ({ data }) => {
        balanceChanges += data.balance.increment;
      },
    },
    pluggyBankIgnored: { findMany: async () => [] },
    statementImportIdentity: {
      findMany: async () => identities,
      createMany: async ({ data }) => identities.push(...data),
    },
    category: { findMany: async () => [] },
    transaction: {
      findMany: async () => ledger,
      createMany: async ({ data }) => entries.push(...data),
    },
  };
  return { tx, identities, entries, balanceChanges: () => balanceChanges };
}

function existing(id, description, amount, day, externalId = null) {
  return {
    id,
    accountId: "bank",
    date: new Date(day),
    description,
    amount: { toNumber: () => amount },
    kind: "SAIDA",
    categoryId: null,
    cofrinhoMovement: null,
    statementImportIdentities: [{ externalId, origin: "csv", sourceBalanceCents: null }],
  };
}

function pix(id, amount, name) {
  return {
    id,
    amount,
    type: "DEBIT",
    status: "POSTED",
    description: "Pix enviado",
    operationType: "PIX",
    date: "2026-12-11",
    paymentData: { receiver: { name } },
  };
}

function sync(
  tx,
  transactions,
  previousReview = null,
  stageOnly = false,
  holdFetchedForReview = false,
  holdPreviousForReview = false,
) {
  return syncBankLedger(tx, {
    accountId: "bank",
    user: { id: "user", name: "Ana da Silva" },
    rows: parsePluggyBankRows(transactions, "2026-12-01", "2026-12-11"),
    previousReview,
    transactions,
    merchants: [],
    stageOnly,
    holdFetchedForReview,
    holdPreviousForReview,
  });
}

test("targeted coverage requires an actual inclusive interval within the provider's São Paulo date limits", () => {
  const now = new Date("2026-12-15T01:00:00Z");
  assert.deepEqual(requestedPluggySyncRange("2025-12-14", "2026-12-14", now), {
    firstDay: "2025-12-14",
    lastDay: "2026-12-14",
  });
  assert.deepEqual(requestedPluggySyncRange("2026-12-14", "2026-12-14", now), {
    firstDay: "2026-12-14",
    lastDay: "2026-12-14",
  });
  assert.equal(requestedPluggySyncRange("2025-12-13", "2026-12-14", now), null);
  assert.equal(requestedPluggySyncRange("2026-12-14", "2026-12-15", now), null);
  assert.equal(requestedPluggySyncRange("2026-02-30", "2026-12-14", now), null);
  assert.equal(requestedPluggySyncRange("2026-12-14", "2026-12-13", now), null);
  assert.equal(requestedPluggySyncRange(["2026-12-14"], "2026-12-14", now), null);
});

test("targeted coverage preserves other pending rows and keeps its own rows for explicit review across normal sync", async () => {
  const fixture = bankFixture();
  const older = { ...pix("older", -40, "Café da Vila"), date: "2026-12-07" };
  const ordinary = await sync(fixture.tx, [older], null, true);
  const target = pix("coverage", -22, "Farmácia Vila Nova");
  const staged = await sync(fixture.tx, [target], { kind: "bank", rows: ordinary.rows }, true, true);
  assert.deepEqual(
    staged.rows.map(({ externalId, manualReview }) => [externalId, manualReview]),
    [
      ["older", undefined],
      ["coverage", true],
    ],
  );
  assert.equal(staged.added, 0);
  assert.equal(staged.entries.filter(({ status }) => status === "created" || status === "matched").length, 0);
  assert.equal(fixture.balanceChanges(), 0);

  const refreshed = { ...target, amount: -24 };
  const scheduled = await sync(fixture.tx, [refreshed], { kind: "bank", rows: staged.rows });
  assert.equal(scheduled.added, 1);
  assert.equal(fixture.balanceChanges(), -40);
  assert.deepEqual(
    scheduled.rows.map(({ externalId, manualReview, amountCents }) => ({
      externalId,
      manualReview,
      amountCents,
    })),
    [{ externalId: "coverage", manualReview: true, amountCents: -2400 }],
  );

  fixture.identities.push({ externalId: "coverage", transactionId: "reviewed-locally" });
  const reviewed = await sync(fixture.tx, [refreshed], { kind: "bank", rows: scheduled.rows });
  assert.equal(reviewed.added, 0);
  assert.equal(reviewed.alreadyPresent, 1);
  assert.deepEqual(reviewed.rows, []);
});

test("review mode keeps both prior and newly fetched rows manual after switching to automatic", async () => {
  const fixture = bankFixture();
  const older = { ...pix("older", -40, "Café da Vila"), date: "2026-12-07" };
  const previous = await sync(fixture.tx, [older], null, true);
  const current = pix("new", -22, "Farmácia Vila Nova");
  const staged = await sync(fixture.tx, [current], { kind: "bank", rows: previous.rows }, true, true, true);
  const automatic = await sync(fixture.tx, [current], { kind: "bank", rows: staged.rows });
  assert.deepEqual(
    automatic.rows.map(({ externalId, manualReview }) => [externalId, manualReview]),
    [
      ["older", true],
      ["new", true],
    ],
  );
  assert.equal(automatic.added, 0);
  assert.equal(fixture.balanceChanges(), 0);
});

test("bank import rules enrich only new entries and retain source text for cross-source matching", async () => {
  const fixture = bankFixture();
  const purchase = pix("pluggy-source", -23, "Padaria Bom Pão");
  const rows = parsePluggyBankRows([purchase], "2026-12-01", "2026-12-11");
  const rules = [
    {
      id: "personal",
      scope: "bank",
      operator: "exact",
      pattern: "Padaria Bom Pão",
      normalizedPattern: "padaria bom pao",
      enabled: true,
      description: "Breakfast",
      merchantId: "bakery-merchant",
      categoryId: "food-category",
      categoryKind: "DESPESA",
      tagIds: [],
    },
  ];
  const request = {
    accountId: "bank",
    user: { id: "user", name: "Ana da Silva" },
    rows,
    previousReview: null,
    transactions: [purchase],
    merchants: [],
    rules,
  };
  const imported = await syncBankLedger(fixture.tx, request);
  assert.equal(imported.added, 1);
  assert.equal(fixture.entries[0].description, "Breakfast");
  assert.equal(fixture.entries[0].merchantId, "bakery-merchant");
  assert.equal(fixture.entries[0].categoryId, "food-category");
  assert.match(fixture.identities[0].sourceDescription, /Padaria Bom Pão/);
  assert.equal(fixture.identities[0].externalId, "pluggy-source");

  const csvEntry = existing("csv-entry", "Breakfast", -23, "2026-12-11");
  csvEntry.statementImportIdentities[0].sourceDescription = fixture.identities[0].sourceDescription;
  const overlap = bankFixture([csvEntry]);
  const matched = await syncBankLedger(overlap.tx, request);
  assert.equal(matched.added, 0);
  assert.deepEqual(matched.rows, []);
  assert.equal(overlap.identities[0].transactionId, "csv-entry");
  assert.equal(overlap.entries.length, 0);
});

test("stages the whole first batch without writing balances, entries or identities", async () => {
  const fixture = bankFixture([existing("csv-entry", "Padaria Bom Pão", -25, "2026-12-09")]);
  const result = await sync(
    fixture.tx,
    [pix("remote-1", -25, "Padaria Bom Pão"), pix("remote-2", -40, "Café da Vila")],
    null,
    true,
  );
  assert.equal(result.added, 0);
  assert.equal(result.rows.length, 2);
  assert.equal(fixture.entries.length, 0);
  assert.equal(fixture.identities.length, 0);
  assert.equal(fixture.balanceChanges(), 0);
});

test("records a first oversized review as blocked without a previous review", async () => {
  const fixture = bankFixture();
  const transactions = Array.from({ length: MAX_STATEMENT_ROWS + 1 }, (_, index) =>
    pix(`first-${index}`, -1000 - index, "Card company"),
  );
  assert.deepEqual(await sync(fixture.tx, transactions, null, true), {
    blocked: true,
    added: 0,
    alreadyPresent: 0,
    rows: [],
    entries: [],
  });
  assert.equal(fixture.entries.length, 0);
});

test("rechecks queued rows, links unique CSV matches across close dates and leaves own transfers pending", async () => {
  const fixture = bankFixture([existing("csv-entry", "Padaria Bom Pão", -25, "2026-12-09")]);
  const initial = await sync(
    fixture.tx,
    [
      pix("remote-match", -25, "Padaria Bom Pão"),
      pix("external-pix", -40, "Café da Vila"),
      pix("own-pix", -71, "Ana da Silva"),
    ],
    null,
    true,
  );
  const result = await sync(fixture.tx, [], { kind: "bank", rows: initial.rows });
  assert.equal(result.added, 1);
  assert.deepEqual(
    result.rows.map(({ externalId }) => externalId),
    ["own-pix"],
  );
  assert.equal(fixture.balanceChanges(), -40);
  assert.equal(fixture.identities.find(({ externalId }) => externalId === "remote-match").transactionId, "csv-entry");

  const again = await sync(
    fixture.tx,
    [pix("remote-match", -25, "Padaria Bom Pão"), pix("external-pix", -40, "Café da Vila")],
    { kind: "bank", rows: result.rows },
  );
  assert.equal(again.added, 0);
  assert.equal(again.alreadyPresent, 2);
  assert.equal(again.rows.length, 1);
  assert.equal(fixture.entries.length, 1);
  assert.equal(fixture.balanceChanges(), -40);
});

test("keeps equal repeated amounts and entries associated with an external ID in review", async () => {
  const fixture = bankFixture([
    existing("single-csv-entry", "Padaria Bom Pão", -25, "2026-12-11"),
    existing("other-id-entry", "Café da Vila", -42, "2026-12-11", "prior-bank-id"),
  ]);
  const result = await sync(fixture.tx, [
    pix("possible-duplicate-1", -25, "Padaria Bom Pão"),
    pix("possible-duplicate-2", -25, "Padaria Bom Pão"),
    pix("possible-duplicate-3", -42, "Café da Vila"),
  ]);
  assert.equal(result.added, 0);
  assert.equal(result.rows.length, 3);
  assert.equal(fixture.identities.length, 0);
});

test("suggests the whole shifted day only for an exact set of signed amounts with a matching memo", () => {
  const amounts = [1000, -750, -250];
  const rows = amounts.map((amountCents, index) => ({
    line: index + 1,
    date: "2026-09-07",
    description: index === 1 ? "Pagamento da fatura" : "Operação do banco",
    detail: null,
    amountCents,
    category: null,
    existingId: null,
  }));
  const ledger = amounts.map((amountCents, index) => ({
    id: `existing-${index}`,
    accountId: "bank",
    date: "2026-09-08",
    description: index === 1 ? "Pagamento da fatura" : "Descrição local",
    amountCents,
    categoryId: null,
    isTransfer: false,
    hasStatementIdentity: false,
  }));
  const detect = (source, local) => {
    const matches = matchStatementRows(source, local, [], "bank", "Ana da Silva");
    return shiftedBankDayMatches(source, matches, local, "bank", bankCandidateUses(matches));
  };

  assert.deepEqual(
    [...detect(rows, ledger)],
    [
      [1, "existing-0"],
      [2, "existing-1"],
      [3, "existing-2"],
    ],
  );
  assert.equal(detect(rows, [...ledger, { ...ledger[0], id: "unrelated", amountCents: 400 }]).size, 0);
  assert.equal(
    detect(
      rows,
      ledger.map((entry) => ({ ...entry, description: "Descrição sem correspondência" })),
    ).size,
    0,
  );
  assert.equal(
    detect(
      rows,
      ledger.map((entry) => ({ ...entry, date: "2026-09-09" })),
    ).size,
    0,
  );
});

test("automatic sync links a complete shifted batch without inserting new entries or changing the balance", async () => {
  const fixture = bankFixture([
    existing("old-credit", "Crédito anotado", 100, "2026-12-10"),
    existing("old-invoice", "Pagamento da fatura", -75, "2026-12-10"),
    existing("old-debit", "Outra descrição", -25, "2026-12-10"),
  ]);
  const transactions = [
    { ...pix("shifted-credit", 100, "Ana da Silva"), type: "CREDIT" },
    { ...pix("shifted-invoice", -75, "Cartão"), description: "Pagamento da fatura" },
    pix("shifted-debit", -25, "Café da Vila"),
  ];
  const staged = await sync(fixture.tx, transactions, null, true);
  assert.equal(staged.rows.length, 3);
  const result = await sync(fixture.tx, transactions);
  const { entries, ...counts } = result;
  assert.deepEqual(counts, { added: 0, rows: [], blocked: false, alreadyPresent: 3 });
  assert.ok(entries.every(({ status }) => status === "matched"));
  assert.deepEqual(
    new Set(entries.map(({ transactionId }) => transactionId)),
    new Set(["old-credit", "old-invoice", "old-debit"]),
  );
  assert.deepEqual(
    new Map(fixture.identities.map(({ externalId, transactionId }) => [externalId, transactionId])),
    new Map([
      ["shifted-credit", "old-credit"],
      ["shifted-invoice", "old-invoice"],
      ["shifted-debit", "old-debit"],
    ]),
  );
  await sync(fixture.tx, transactions);
  assert.equal(fixture.identities.length, 3);
  assert.equal(fixture.entries.length, 0);
  assert.equal(fixture.balanceChanges(), 0);
});

test("keeps provider-identified bill payments pending after they leave the query window", async () => {
  const fixture = bankFixture();
  const item = {
    ...pix("payment-from-bank", -75, "Financeira"),
    operationType: "PAGAMENTO_FATURA",
    description: "Débito",
  };
  const first = await sync(fixture.tx, [item]);
  assert.equal(first.rows.length, 1);
  assert.equal(first.rows[0].invoicePayment, true);
  const later = await sync(fixture.tx, [], { kind: "bank", rows: first.rows });
  assert.equal(later.added, 0);
  assert.equal(later.rows.length, 1);
  assert.equal(fixture.entries.length, 0);
  assert.equal(fixture.balanceChanges(), 0);
});

test("exposes known, matched, created and review history from the same run", async () => {
  const fixture = bankFixture([existing("csv-entry", "Padaria Bom Pão", -25, "2026-12-11")]);
  fixture.identities.push({ externalId: "known", transactionId: "existing-bank-entry" });
  const result = await sync(fixture.tx, [
    pix("known", -10, "Known counterparty"),
    pix("match", -25, "Padaria Bom Pão"),
    pix("new", -40, "Café da Vila"),
    pix("own", -71, "Ana da Silva"),
  ]);
  const byId = new Map(result.entries.map((entry) => [entry.externalId, entry]));
  assert.equal(byId.size, 4);
  assert.deepEqual(byId.get("known"), {
    externalId: "known",
    date: "2026-12-11",
    description: "Pix enviado · Known counterparty",
    amountCents: -1000,
    status: "known",
    transactionId: "existing-bank-entry",
  });
  assert.equal(byId.get("match").status, "matched");
  assert.equal(byId.get("match").transactionId, "csv-entry");
  assert.equal(byId.get("new").status, "created");
  assert.equal(byId.get("new").transactionId, fixture.entries[0].id);
  assert.equal(byId.get("own").status, "review");
  assert.equal(byId.get("own").transactionId, undefined);
});

test("a blocked batch returns only the preserved review without recording tentative writes", async () => {
  const fixture = bankFixture([existing("csv-entry", "Padaria Bom Pão", -25, "2026-12-11")]);
  const previous = {
    kind: "bank",
    rows: [
      {
        externalId: "previous",
        date: "2026-12-11",
        description: "Pix enviado",
        detail: "Ana da Silva",
        amountCents: -1234,
      },
    ],
  };
  const invoices = Array.from({ length: MAX_STATEMENT_ROWS }, (_, index) => ({
    ...pix(`bill-${index}`, -1000 - index, "Card company"),
    operationType: "PAGAMENTO_FATURA",
  }));
  const result = await sync(
    fixture.tx,
    [pix("matched-but-blocked", -25, "Padaria Bom Pão"), pix("new-but-blocked", -40, "Café da Vila"), ...invoices],
    previous,
  );
  assert.equal(result.blocked, true);
  assert.equal(result.alreadyPresent, 0);
  assert.deepEqual(result.rows, previous.rows);
  assert.deepEqual(result.entries, [
    {
      externalId: "previous",
      date: "2026-12-11",
      description: "Pix enviado · Ana da Silva",
      amountCents: -1234,
      status: "review",
    },
  ]);
  assert.equal(fixture.entries.length, 0);
  assert.equal(fixture.identities.length, 0);
  assert.equal(fixture.balanceChanges(), 0);
});
