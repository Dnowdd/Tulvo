import assert from "node:assert/strict";
import * as crypto from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  stdin: {
    contents: `
      export { previewStatementImport, commitStatementImport } from "./lib/actions/statement-import";
      export { loadPluggyReviewCenter, confirmPluggyTransfer } from "./lib/actions/pluggy-review-center";
      export { syncBankLedger, parsePluggyBankRows } from "./lib/pluggy/sync-bank";
      export { loadImportRules } from "./lib/import-rules/data";
      export { bankReviewCsv } from "./lib/pluggy/sync-review";
    `,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
  },
  platform: "node",
  external: [
    "server-only",
    "next/cache",
    "next-intl/server",
    "@/lib/prisma",
    "@/lib/session",
    "@/lib/merchants/data",
    "@/lib/pluggy/connection",
  ],
  bundle: true,
  write: false,
  format: "cjs",
});

const user = { id: "user", email: "test@example.org", name: "Ana da Silva" };
const decimal = (value) => ({ toNumber: () => value });
const statement = (lines, header = "Date;Description;Amount;Balance") => [header, ...lines].join("\n");

function fixture(rules = []) {
  let beforeTransaction;
  let state = {
    balances: { bank: 1000, other: 1000 },
    ledger: [],
    identities: [],
    links: [],
    tagLinks: [],
  };

  function client(current) {
    function hydrate(row) {
      const statementImportIdentities = current.identities.filter(({ transactionId }) => transactionId === row.id);
      return {
        ...row,
        date: new Date(row.date),
        amount: decimal(row.amount),
        cofrinhoMovement: null,
        statementImportIdentities,
        _count: { statementImportIdentities: statementImportIdentities.length },
      };
    }
    function ledgerMatches(row, where) {
      return (
        (!where.id || where.id.in.includes(row.id)) &&
        (!where.accountId || row.accountId === where.accountId) &&
        (where.amount === undefined || row.amount === where.amount) &&
        (!where.date || (new Date(row.date) >= where.date.gte && new Date(row.date) <= where.date.lte))
      );
    }
    function account(id) {
      return { id, name: id, balance: decimal(current.balances[id]) };
    }
    return {
      bankAccount: {
        findFirst: async ({ where }) => account(where.id),
        findMany: async ({ where }) => where.id.in.map(account),
        update: async ({ where, data }) => {
          current.balances[where.id] += data.balance.increment;
        },
      },
      pluggyBankIgnored: {
        findMany: async () => [],
        createMany: async ({ data }) => assert.deepEqual(data, []),
      },
      importRule: { findMany: async () => rules },
      tag: {
        update: async ({ where, data }) => {
          for (const { id } of data.transactions.connect) current.tagLinks.push({ tagId: where.id, transactionId: id });
        },
      },
      statementImportIdentity: {
        findMany: async ({ where }) =>
          current.identities
            .filter(
              (row) =>
                (!where.accountId || row.accountId === where.accountId) &&
                (!where.externalId || where.externalId.in.includes(row.externalId)) &&
                (!where.fingerprint || where.fingerprint.in.includes(row.fingerprint)) &&
                (!where.OR ||
                  where.OR.some(
                    ({ accountId, externalId }) =>
                      row.accountId === accountId && externalId.in.includes(row.externalId),
                  )),
            )
            .map((row) => ({
              ...row,
              transaction: current.ledger.find(({ id }) => row.transactionId === id),
            })),
        createMany: async ({ data }) => {
          for (const row of data) {
            if (
              current.identities.some(
                (existing) =>
                  existing.accountId === row.accountId &&
                  (existing.fingerprint === row.fingerprint ||
                    (row.externalId !== null && existing.externalId === row.externalId)),
              )
            )
              throw { code: "P2002" };
            current.identities.push(row);
          }
        },
      },
      category: { findMany: async () => [] },
      transaction: {
        findMany: async ({ where }) => current.ledger.filter((row) => ledgerMatches(row, where)).map(hydrate),
        findFirst: async ({ where }) => current.ledger.find((row) => ledgerMatches(row, where)) ?? null,
        createMany: async ({ data }) => current.ledger.push(...data),
        update: async ({ where, data }) =>
          Object.assign(
            current.ledger.find(({ id }) => id === where.id),
            data,
          ),
      },
      pluggyLink: {
        findFirst: async ({ where }) =>
          current.links.find(
            (link) => link.id === where.id && (!where.bankAccountId || link.bankAccountId === where.bankAccountId),
          ) ?? null,
        findMany: async () => current.links,
        update: async ({ where, data }) =>
          Object.assign(
            current.links.find(({ id }) => id === where.id),
            data,
          ),
      },
    };
  }

  const prisma = new Proxy(
    {
      async $transaction(callback, options) {
        assert.equal(options.isolationLevel, "Serializable");
        if (beforeTransaction) {
          const prepare = beforeTransaction;
          beforeTransaction = undefined;
          prepare(state);
        }
        const draft = structuredClone(state);
        const result = await callback(client(draft));
        state = draft;
        return result;
      },
    },
    {
      get(target, name) {
        return name in target ? target[name] : client(state)[name];
      },
    },
  );
  const bundle = { exports: {} };
  new Function("module", "require", "process", outputFiles[0].text)(
    bundle,
    (name) => {
      switch (name) {
        case "node:crypto":
          return crypto;
        case "next/cache":
          return { revalidatePath() {} };
        case "next-intl/server":
          return { getTranslations: async () => (key) => key };
        case "@/lib/prisma":
          return { prisma };
        case "@/lib/session":
          return { requireUser: async () => user };
        case "@/lib/pluggy/connection":
          return { pluggyAllowedUser: async () => user };
        case "@/lib/merchants/data":
          return { loadMerchantCandidates: async () => [] };
        case "server-only":
          return {};
        default:
          throw new Error(`Unexpected dependency: ${name}`);
      }
    },
    { env: { PLUGGY_ENABLED: "on" } },
  );
  const actions = {
    ...bundle.exports,
    sync(transactions, accountId = "bank") {
      return prisma.$transaction(
        async (tx) =>
          bundle.exports.syncBankLedger(tx, {
            accountId,
            user,
            rows: bundle.exports.parsePluggyBankRows(transactions, "2026-12-01", "2026-12-11"),
            previousReview: null,
            transactions,
            merchants: [],
            rules: await bundle.exports.loadImportRules(user.id, tx),
          }),
        { isolationLevel: "Serializable" },
      );
    },
  };
  return {
    actions,
    state: () => state,
    beforeNextTransaction(callback) {
      beforeTransaction = callback;
    },
  };
}

function form(accountId, csv, decisions = [], reviewLinkId) {
  const data = new FormData();
  data.set("file", new File([csv], "statement.csv", { type: "text/csv" }));
  data.set("accountId", accountId);
  data.set("decisions", JSON.stringify(decisions));
  if (reviewLinkId) data.set("pluggyReviewLinkId", reviewLinkId);
  return data;
}

function debit(id, description, amount, date = "2026-12-11") {
  return { id, description, amount, type: "DEBIT", status: "POSTED", date };
}

async function preview(actions, accountId, csv, linkId) {
  const result = await actions.previewStatementImport(form(accountId, csv, [], linkId));
  assert.equal(result.ok, true, result.error);
  return result.data.rows;
}

async function commit(actions, accountId, csv, decisions, linkId) {
  const result = await actions.commitStatementImport(form(accountId, csv, decisions, linkId));
  assert.equal(result.ok, true, result.error);
  return result.data;
}

test("a personal description can change a CSV entry without breaking its Pluggy reconciliation", async () => {
  const { actions, state } = fixture([
    {
      id: "grocery-rule",
      userId: user.id,
      enabled: true,
      scope: "all",
      operator: "exact",
      pattern: "GROCERY NORTH",
      normalizedPattern: "grocery north",
      description: "Weekly groceries",
      merchant: null,
      category: null,
      tags: [],
    },
  ]);
  const csv = statement(["2026-12-11;GROCERY NORTH;-19.63;980.37"]);
  const [row] = await preview(actions, "bank", csv);
  assert.equal(row.ruleSuggestion.description, "Weekly groceries");
  await commit(actions, "bank", csv, [
    { line: row.line, action: "import", description: row.ruleSuggestion.description },
  ]);
  const synced = await actions.sync([debit("fixture-pluggy-rule", "GROCERY NORTH", 19.63)]);
  assert.equal(synced.alreadyPresent, 1);
  assert.equal(state().ledger.length, 1);
  assert.equal(state().ledger[0].description, "Weekly groceries");
  assert.equal(state().identities[0].sourceDescription, "GROCERY NORTH");
  assert.deepEqual(
    state().identities.map(({ origin }) => origin),
    ["csv", "pluggy"],
  );
});

const tagRule = {
  id: "tag-rule",
  userId: user.id,
  enabled: true,
  scope: "all",
  operator: "exact",
  pattern: "GROCERY NORTH",
  normalizedPattern: "grocery north",
  description: null,
  merchant: null,
  category: null,
  tags: [
    { id: "tag-home", userId: user.id, name: "Home", hue: 10 },
    { id: "tag-foreign", userId: "someone-else", name: "Foreign", hue: 20 },
  ],
};

test("a rule with tags previews them and tags a new CSV entry on import, ignoring foreign tags", async () => {
  const { actions, state } = fixture([tagRule]);
  const csv = statement(["2026-12-11;GROCERY NORTH;-19.63;980.37"]);
  const [row] = await preview(actions, "bank", csv);
  assert.deepEqual(row.ruleSuggestion.tags, [{ id: "tag-home", name: "Home", hue: 10 }]);
  await commit(actions, "bank", csv, [{ line: row.line, action: "import" }]);
  assert.equal(state().ledger.length, 1);
  assert.deepEqual(state().tagLinks, [{ tagId: "tag-home", transactionId: state().ledger[0].id }]);
});

test("a rule with tags tags entries created by Pluggy sync and leaves existing matches untouched", async () => {
  const { actions, state } = fixture([tagRule]);
  const synced = await actions.sync([debit("fixture-pluggy-tag", "GROCERY NORTH", 19.63)]);
  assert.equal(synced.added, 1);
  assert.deepEqual(state().tagLinks, [{ tagId: "tag-home", transactionId: state().ledger[0].id }]);
  await actions.sync([debit("fixture-pluggy-tag", "GROCERY NORTH", 19.63)]);
  assert.equal(state().ledger.length, 1);
  assert.equal(state().tagLinks.length, 1);
});

test("CSV with running balance followed by Pluggy stays idempotent for shifted Pix and bill payment", async () => {
  const { actions, state } = fixture();
  const csv = statement([
    "2026-12-10;Pix enviado Padaria Bom Pão;-24.00;976.00",
    "2026-12-10;Pagto de fatura;-90.00;886.00",
  ]);
  const rows = await preview(actions, "bank", csv);
  await commit(
    actions,
    "bank",
    csv,
    rows.map(({ line }) => ({ line, action: "import" })),
  );
  const bank = [
    { ...debit("pix", "Pix enviado", -24), paymentData: { receiver: { name: "Padaria Bom Pão" } } },
    debit("bill", "Pagamento da fatura", -90),
  ];
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await actions.sync(bank);
    assert.equal(result.added, 0);
    assert.equal(result.alreadyPresent, 2);
    assert.deepEqual(result.rows, []);
  }
  assert.equal(state().ledger.length, 2);
  assert.equal(state().balances.bank, 886);
  assert.equal(state().identities.length, 4);
  assert.ok(state().ledger.every(({ importOrigin }) => importOrigin === "csv"));
  assert.deepEqual(
    state().identities.map(({ origin, matchReason }) => [origin, matchReason]),
    [
      ["csv", "created"],
      ["csv", "created"],
      ["pluggy", "automatic"],
      ["pluggy", "automatic"],
    ],
  );
});

test("Pluggy followed by CSV with running balance reuses shifted Pix and bill payment", async () => {
  const { actions, state } = fixture();
  const bank = [
    { ...debit("pix", "Pix enviado", -24), paymentData: { receiver: { name: "Padaria Bom Pão" } } },
    debit("bill", "Pagamento da fatura", -90),
  ];
  const pending = await actions.sync(bank);
  assert.equal(pending.added, 1);
  assert.equal(pending.rows.length, 1);
  assert.equal(pending.rows[0].invoicePayment, true);
  state().links.push({ id: "link", bankAccountId: "bank", pendingReview: { kind: "bank", rows: pending.rows } });
  const reviewCsv = actions.bankReviewCsv(pending.rows);
  const [bill] = await preview(actions, "bank", reviewCsv, "link");
  await commit(actions, "bank", reviewCsv, [{ line: bill.line, action: "import" }], "link");

  const csv = statement([
    "2026-12-10;Pix enviado Padaria Bom Pão;-24.00;976.00",
    "2026-12-10;Pagto de fatura;-90.00;886.00",
  ]);
  const rows = await preview(actions, "bank", csv);
  assert.ok(rows.every(({ candidates }) => candidates[0].confidence >= 85));
  const choices = rows.map(({ line, candidates }) => ({ line, action: "match", transactionId: candidates[0].id }));
  const linked = await commit(actions, "bank", csv, choices);
  assert.equal(linked.matched, 2);
  assert.equal(linked.imported, 0);
  assert.equal((await commit(actions, "bank", csv, choices)).alreadyImported, 2);
  assert.equal(state().ledger.length, 2);
  assert.equal(state().balances.bank, 886);
  assert.ok(state().ledger.every(({ importOrigin }) => importOrigin === "pluggy"));
  assert.deepEqual(
    state().identities.map(({ origin, matchReason }) => [origin, matchReason]),
    [
      ["pluggy", "created"],
      ["pluggy", "created"],
      ["csv", "manual"],
      ["csv", "manual"],
    ],
  );
});

test("split provenance preserves an existing transaction and marks new legs from the statement", async () => {
  for (const divide of [false, true]) {
    const { actions, state } = fixture();
    state().ledger.push({
      id: "original",
      userId: user.id,
      accountId: "bank",
      description: "Compras",
      date: new Date("2026-12-11"),
      amount: -25,
      kind: "SAIDA",
    });
    const csv = statement(["2026-12-11;Compra A;-10.00;990.00", "2026-12-11;Compra B;-15.00;975.00"]);
    const rows = await preview(actions, "bank", csv);
    await commit(
      actions,
      "bank",
      csv,
      rows.map(({ line }) => ({ line, action: "split", transactionId: "original", divide })),
    );
    assert.equal(state().ledger[0].importOrigin, undefined);
    assert.equal(state().ledger.length, divide ? 2 : 1);
    if (divide) assert.equal(state().ledger[1].importOrigin, "csv");
    assert.equal(state().identities.length, 2);
    assert.ok(state().identities.every(({ origin, matchReason }) => origin === "csv" && matchReason === "split"));
    assert.equal(state().balances.bank, 1000);
  }
});

test("different authoritative IDs cannot be merged even by a manual submission", async () => {
  const { actions, state } = fixture();
  await actions.sync([debit("pluggy-id", "Padaria", -24)]);
  const csv = statement(["2026-12-11;Padaria;-24.00;976.00;csv-id"], "Date;Description;Amount;Balance;Transaction ID");
  const [row] = await preview(actions, "bank", csv);
  assert.equal(row.candidates.length, 1);
  assert.ok(row.candidates[0].confidence < 85);
  assert.ok(row.candidates[0].reasons.some(({ code }) => code === "conflictingBankIdentity"));
  const blocked = await actions.commitStatementImport(
    form("bank", csv, [{ line: row.line, action: "match", transactionId: row.candidates[0].id }]),
  );
  assert.deepEqual(blocked, { ok: false, error: "alreadyLinked" });
  assert.equal(state().ledger.length, 1);
  assert.equal(state().identities.length, 1);
  assert.equal(state().balances.bank, 976);
});

test("partial CSVs with indistinguishable purchases but different running balances cannot be merged", async () => {
  const { actions, state } = fixture();
  const first = statement(["2026-12-11;Padaria;-24.00;976.00"]);
  const second = statement(["2026-12-11;Padaria;-24.00;952.00"]);
  const [original] = await preview(actions, "bank", first);
  await commit(actions, "bank", first, [{ line: original.line, action: "import" }]);
  assert.equal(state().identities[0].sourceBalanceCents, 97600n);
  assert.equal(state().identities[0].origin, "csv");
  const [possible] = await preview(actions, "bank", second);
  assert.equal(possible.candidates.length, 1);
  assert.ok(possible.candidates[0].confidence < 85);
  assert.ok(possible.candidates[0].reasons.some(({ code }) => code === "conflictingBankIdentity"));
  const blocked = await actions.commitStatementImport(
    form("bank", second, [{ line: possible.line, action: "match", transactionId: possible.candidates[0].id }]),
  );
  assert.deepEqual(blocked, { ok: false, error: "alreadyLinked" });
  assert.equal(state().balances.bank, 976);
  await commit(actions, "bank", second, [{ line: possible.line, action: "import" }]);
  for (const file of [first, second]) {
    const [repeated] = await preview(actions, "bank", file);
    assert.ok(repeated.existingId);
  }
  assert.equal(state().ledger.length, 2);
  assert.equal(state().balances.bank, 952);
});

test("separate Pluggy IDs for indistinguishable purchases stay separate even when reviewed sequentially", async () => {
  const { actions, state } = fixture();
  const first = debit("first-purchase", "Padaria", -24);
  const second = debit("second-purchase", "Padaria", -24);
  await actions.sync([first]);
  const pending = await actions.sync([second]);
  assert.equal(pending.added, 0);
  assert.equal(pending.rows.length, 1);
  state().links.push({ id: "link", bankAccountId: "bank", pendingReview: { kind: "bank", rows: pending.rows } });
  const csv = actions.bankReviewCsv(pending.rows);
  const [row] = await preview(actions, "bank", csv, "link");
  assert.ok(row.candidates[0].reasons.some(({ code }) => code === "conflictingBankIdentity"));
  const blocked = await actions.commitStatementImport(
    form("bank", csv, [{ line: row.line, action: "match", transactionId: row.candidates[0].id }], "link"),
  );
  assert.deepEqual(blocked, { ok: false, error: "alreadyLinked" });
  assert.equal(state().ledger.length, 1);
  await commit(actions, "bank", csv, [{ line: row.line, action: "import" }], "link");
  const repeated = await actions.sync([first, second]);
  assert.equal(repeated.alreadyPresent, 2);
  assert.equal(repeated.added, 0);
  assert.equal(state().ledger.length, 2);
  assert.equal(state().balances.bank, 952);
});

test("legacy entries with no bank ID stay available for explicit matching without being merged by sync", async () => {
  const { actions, state } = fixture();
  const legacyCsv = statement(["2026-12-11;Padaria;-24.00;976.00"]);
  const [first] = await preview(actions, "bank", legacyCsv);
  await commit(actions, "bank", legacyCsv, [{ line: first.line, action: "import" }]);
  state().ledger[0].importOrigin = null;
  Object.assign(state().identities[0], { origin: null, sourceBalanceCents: null, matchReason: null });

  const remote = debit("pluggy-id", "Padaria", -24);
  const pending = await actions.sync([remote]);
  assert.equal(pending.rows.length, 1);
  assert.equal(pending.added, 0);
  state().links.push({ id: "link", bankAccountId: "bank", pendingReview: { kind: "bank", rows: pending.rows } });
  const csv = actions.bankReviewCsv(pending.rows);
  const [row] = await preview(actions, "bank", csv, "link");
  assert.ok(row.candidates[0].confidence < 85);
  assert.ok(!row.candidates[0].reasons.some(({ code }) => code === "conflictingBankIdentity"));
  await commit(
    actions,
    "bank",
    csv,
    [{ line: row.line, action: "match", transactionId: row.candidates[0].id }],
    "link",
  );
  assert.equal(state().ledger.length, 1);
  assert.equal(state().balances.bank, 976);
  assert.equal(state().ledger[0].importOrigin, null);
  assert.deepEqual(
    state().identities.map(({ origin, matchReason }) => [origin, matchReason]),
    [
      [null, null],
      ["pluggy", "manual"],
    ],
  );
  assert.equal((await actions.sync([remote])).alreadyPresent, 1);
});

test("equal-valued purchases and an adjacent-day memo conflict stay for review in both directions", async () => {
  const first = fixture();
  const csv = statement(["2026-12-10;Farmácia;-24.00;976.00"]);
  const [row] = await preview(first.actions, "bank", csv);
  await commit(first.actions, "bank", csv, [{ line: row.line, action: "import" }]);
  const next = await first.actions.sync([debit("a", "Padaria", -24), debit("b", "Padaria", -24)]);
  assert.equal(next.rows.length, 2);
  assert.equal(next.added, 0);
  assert.equal(first.state().ledger.length, 1);

  const second = fixture();
  assert.equal((await second.actions.sync([debit("a", "Padaria", -24), debit("b", "Padaria", -24)])).added, 2);
  const [reverse] = await preview(second.actions, "bank", csv);
  assert.equal(reverse.candidates.length, 2);
  assert.ok(reverse.candidates.every(({ confidence }) => confidence < 85));
  assert.equal(second.state().ledger.length, 2);
});

test("confirming either pending transfer leg consumes both and repeated CSV or Pluggy leaves balances unchanged", async () => {
  for (const sourceAccount of ["bank", "other"]) {
    const { actions, state } = fixture();
    const out = {
      accountId: "bank",
      linkId: "first-link",
      externalId: "provider-out",
      description: "Pix enviado",
      detail: "Ana da Silva",
      date: "2026-12-11",
      amountCents: -2400,
    };
    const incoming = {
      accountId: "other",
      linkId: "second-link",
      externalId: "provider-in",
      description: "Pix recebido",
      detail: "Ana da Silva",
      date: "2026-12-11",
      amountCents: 2400,
    };
    const extra = {
      ...incoming,
      externalId: "different-in",
      amountCents: 8100,
      description: "Depósito de terceiro",
      detail: null,
    };
    state().links.push(
      { id: out.linkId, bankAccountId: out.accountId, pendingReview: { kind: "bank", rows: [out] } },
      {
        id: incoming.linkId,
        bankAccountId: incoming.accountId,
        pendingReview: { kind: "bank", rows: [incoming, extra], initial: true },
      },
    );

    const selected = sourceAccount === "bank" ? out : incoming;
    const opposite = sourceAccount === "bank" ? incoming : out;
    const pluggyReview = actions.bankReviewCsv([selected]);
    const [row] = await preview(actions, sourceAccount, pluggyReview, selected.linkId);
    assert.equal(row.pendingTransferAccountId, opposite.accountId);
    assert.equal(row.pendingTransferExternalId, opposite.externalId);
    const decision = {
      line: row.line,
      action: "import",
      transferAccountId: opposite.accountId,
      confirmPendingTransfer: opposite.externalId,
    };
    const stale = await actions.commitStatementImport(
      form(sourceAccount, pluggyReview, [{ ...decision, confirmPendingTransfer: "changed-id" }], selected.linkId),
    );
    assert.deepEqual(stale, { ok: false, error: "statementChanged" });
    assert.equal(state().ledger.length, 0);
    await commit(actions, sourceAccount, pluggyReview, [decision], selected.linkId);
    assert.deepEqual(state().balances, { bank: 976, other: 1024 });
    assert.equal(state().ledger.length, 2);
    assert.equal(state().ledger[0].transferGroupId, state().ledger[1].transferGroupId);
    assert.ok(state().ledger.every(({ kind }) => kind === "MOVIMENTACAO"));
    assert.ok(state().ledger.every(({ importOrigin }) => importOrigin === "pluggy"));
    assert.ok(state().identities.every(({ origin, matchReason }) => origin === "pluggy" && matchReason === "transfer"));
    assert.deepEqual(
      state().links.map(({ pendingReview }) => pendingReview.rows.map(({ externalId }) => externalId)),
      [[], ["different-in"]],
    );
    assert.equal(state().links[1].pendingReview.initial, true);
    assert.deepEqual(
      new Set(state().identities.map(({ externalId }) => externalId)),
      new Set(["provider-out", "provider-in"]),
    );

    for (const item of [out, incoming]) {
      const sign = item.amountCents < 0 ? "DEBIT" : "CREDIT";
      const repeated = await actions.sync(
        [
          {
            ...debit(item.externalId, item.description, item.amountCents / 100),
            type: sign,
            paymentData: { payer: { name: item.detail }, receiver: { name: item.detail } },
          },
        ],
        item.accountId,
      );
      assert.equal(repeated.alreadyPresent, 1);
      assert.equal(repeated.added, 0);
      const csv = statement([
        `${item.date};${item.description} ${item.detail};${item.amountCents / 100};${state().balances[item.accountId]}`,
      ]);
      const [candidate] = await preview(actions, item.accountId, csv);
      assert.equal(candidate.candidates[0].isTransfer, true);
      assert.ok(candidate.candidates[0].confidence >= 85);
      await commit(actions, item.accountId, csv, [
        { line: candidate.line, action: "match", transactionId: candidate.candidates[0].id },
      ]);
    }
    assert.deepEqual(state().balances, { bank: 976, other: 1024 });
    assert.equal(state().ledger.length, 2);
  }
});

test("a transfer recorded from CSV is recognized on both sides by later Pluggy sync", async () => {
  const { actions, state } = fixture();
  const csv = statement(["2026-12-11;Pix enviado Ana da Silva;-24.00;976.00"]);
  const [row] = await preview(actions, "bank", csv);
  assert.equal(row.ownTransfer, true);
  await commit(actions, "bank", csv, [{ line: row.line, action: "import", transferAccountId: "other" }]);

  const outgoing = {
    ...debit("outgoing", "Pix enviado", -24),
    paymentData: { receiver: { name: "Ana da Silva" } },
  };
  const incoming = {
    ...debit("incoming", "Pix recebido", 24),
    type: "CREDIT",
    paymentData: { payer: { name: "Ana da Silva" } },
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    for (const [accountId, transaction] of [
      ["bank", outgoing],
      ["other", incoming],
    ]) {
      const result = await actions.sync([transaction], accountId);
      assert.equal(result.added, 0);
      assert.equal(result.alreadyPresent, 1);
      assert.deepEqual(result.rows, []);
    }
  }

  assert.deepEqual(state().balances, { bank: 976, other: 1024 });
  assert.equal(state().ledger.length, 2);
  assert.equal(state().identities.length, 3);
  assert.ok(state().ledger.every(({ importOrigin }) => importOrigin === "csv"));
  assert.deepEqual(
    state().identities.map(({ matchReason }) => matchReason),
    ["transfer", "automatic", "automatic"],
  );
});

function reviewCenterFixture() {
  const { actions, state, beforeNextTransaction } = fixture();
  const out = {
    externalId: "provider-out",
    description: "Pix enviado",
    detail: "Ana da Silva",
    date: "2026-12-11",
    amountCents: -2400,
  };
  const income = {
    externalId: "provider-in",
    description: "Pix recebido",
    detail: "Ana da Silva",
    date: "2026-12-11",
    amountCents: 2400,
  };
  state().links.push(
    {
      id: "debit-link",
      name: "Bank provider",
      bankAccountId: "bank",
      bankAccount: { id: "bank", name: "Checking", bank: "Source bank" },
      pendingReview: { kind: "bank", rows: [out] },
    },
    {
      id: "credit-link",
      name: "Second provider",
      bankAccountId: "other",
      bankAccount: { id: "other", name: "Savings", bank: "Destination bank" },
      pendingReview: { kind: "bank", rows: [income] },
    },
  );
  async function readPair() {
    const queue = await actions.loadPluggyReviewCenter();
    assert.equal(queue.total, 1);
    assert.equal(queue.totalsByReason.pairedTransfer, 1);
    assert.deepEqual(queue.links, []);
    const [pair] = queue.transfers;
    assert.equal(pair.amountCents, 2400);
    const { sourceLinkId, sourceExternalId, counterpartLinkId, counterpartExternalId, version } = pair;
    return { sourceLinkId, sourceExternalId, counterpartLinkId, counterpartExternalId, version };
  }
  return { actions, state, beforeNextTransaction, readPair };
}

test("review center confirms the two legs only once and removes both from the queue", async () => {
  const { actions, state, readPair } = reviewCenterFixture();
  const pair = await readPair();
  const confirmation = await actions.confirmPluggyTransfer(pair);
  assert.equal(confirmation.ok, true, confirmation.error);
  assert.equal(state().ledger.length, 2);
  assert.deepEqual(state().balances, { bank: 976, other: 1024 });
  assert.equal(state().ledger[0].transferGroupId, state().ledger[1].transferGroupId);
  assert.deepEqual(
    state().links.map(({ pendingReview }) => pendingReview.rows),
    [[], []],
  );
  assert.equal((await actions.loadPluggyReviewCenter()).total, 0);
  assert.deepEqual(await actions.confirmPluggyTransfer(pair), { ok: false, error: "stalePair" });
});

test("review center refuses an existing local entry added after preflight on either leg", async () => {
  for (const [accountId, amount] of [
    ["bank", -24],
    ["other", 24],
  ]) {
    const { actions, state, beforeNextTransaction, readPair } = reviewCenterFixture();
    const pair = await readPair();
    beforeNextTransaction((current) => {
      current.ledger.push({
        id: "manual-local-entry",
        accountId,
        userId: user.id,
        kind: amount > 0 ? "ENTRADA" : "SAIDA",
        description: "Already recorded",
        date: new Date("2026-12-10"),
        amount,
      });
      current.balances[accountId] += amount;
    });
    assert.deepEqual(await actions.confirmPluggyTransfer(pair), { ok: false, error: "entryUnavailable" });
    assert.equal(state().ledger.length, 1);
    assert.equal(state().identities.length, 0);
    const queue = await actions.loadPluggyReviewCenter();
    assert.equal(queue.transfers.length, 0);
    assert.equal(queue.total, 2);
  }
});

test("review center refuses a pair newly flagged as a bill payment while confirming", async () => {
  const { actions, state, beforeNextTransaction, readPair } = reviewCenterFixture();
  const pair = await readPair();
  beforeNextTransaction((current) => {
    current.links[1].pendingReview.rows[0].invoicePayment = true;
  });
  assert.deepEqual(await actions.confirmPluggyTransfer(pair), { ok: false, error: "statementChanged" });
  assert.equal(state().ledger.length, 0);
  const queue = await actions.loadPluggyReviewCenter();
  assert.equal(queue.transfers.length, 0);
  assert.equal(queue.totalsByReason.invoicePayment, 1);
});

test("review center cannot confirm after a source identity is bound between preflight and confirmation", async () => {
  const { actions, state, beforeNextTransaction, readPair } = reviewCenterFixture();
  const pair = await readPair();
  beforeNextTransaction((current) => {
    current.ledger.push({
      id: "other-worker-entry",
      accountId: "bank",
      userId: user.id,
      kind: "SAIDA",
      description: "Pix enviado",
      date: new Date("2026-12-11"),
      amount: -24,
    });
    current.balances.bank -= 24;
    current.identities.push({
      accountId: "bank",
      transactionId: "other-worker-entry",
      externalId: pair.sourceExternalId,
      fingerprint: crypto
        .createHash("sha256")
        .update(JSON.stringify(["bank-id-v1", pair.sourceExternalId]))
        .digest("hex"),
    });
  });
  assert.deepEqual(await actions.confirmPluggyTransfer(pair), { ok: false, error: "statementChanged" });
  assert.equal(state().ledger.length, 1);
  assert.equal(state().links[1].pendingReview.rows.length, 1);
});

test("review center groups card notices and remaining bank rows without double-counting the transfer", async () => {
  const { actions, state } = reviewCenterFixture();
  const bank = state().links[0];
  bank.pendingReview.initial = true;
  bank.pendingReview.rows.push(
    { ...bank.pendingReview.rows[0], externalId: "fee", description: "Tarifa", detail: null, amountCents: -260 },
    {
      ...bank.pendingReview.rows[0],
      externalId: "bill",
      description: "Pagamento de fatura",
      detail: null,
      amountCents: -1000,
    },
  );
  const purchase = { externalId: "purchase", date: "2026-12-11", description: "Padaria", amountCents: 600 };
  state().links.push({
    id: "card-link",
    name: "Card provider",
    creditCard: { id: "card", name: "Credit card" },
    pendingReview: {
      kind: "card",
      rows: [
        purchase,
        { ...purchase, externalId: "refund", issue: "refund" },
        { ...purchase, externalId: "updated", issue: "change" },
        { ...purchase, externalId: "conflict", issue: "conflict" },
        { ...purchase, externalId: "missing", issue: "missing" },
      ],
    },
  });
  const queue = await actions.loadPluggyReviewCenter();
  assert.equal(queue.total, 8);
  assert.deepEqual(queue.totalsByReason, {
    initialBatch: 1,
    invoicePayment: 1,
    cardPurchase: 1,
    cardRefund: 1,
    cardChange: 1,
    cardConflict: 1,
    cardMissing: 1,
    pairedTransfer: 1,
  });
  assert.deepEqual(
    queue.links.map(({ id, count }) => [id, count]),
    [
      ["debit-link", 2],
      ["card-link", 5],
    ],
  );
  assert.deepEqual(
    queue.links[0].rows.map(({ externalId }) => externalId),
    ["fee", "bill"],
  );
});
