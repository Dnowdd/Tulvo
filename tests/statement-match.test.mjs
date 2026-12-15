import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../lib/statement-match.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const exports = {};
vm.runInNewContext(outputText, { exports }, { filename: "statement-match.ts" });
const { matchStatementRows, recordedStatementDescription } = exports;

function row(overrides = {}) {
  return {
    line: 1,
    date: "2026-11-12",
    description: "PIX ENVIADO",
    detail: null,
    amountCents: -1234,
    category: null,
    existingId: null,
    ...overrides,
  };
}

function transaction(id, overrides = {}) {
  return {
    id,
    accountId: "bank",
    date: "2026-11-12",
    description: "PIX ENVIADO",
    amountCents: -1234,
    categoryId: null,
    isTransfer: false,
    hasStatementIdentity: false,
    ...overrides,
  };
}

test("matching keeps the source description as evidence after the import was renamed", () => {
  const comparisonDescription = recordedStatementDescription([
    { sourceDescription: null },
    { sourceDescription: "LOJA DO BAIRRO PEDIDO" },
  ]);
  const [result] = matchStatementRows(
    [row({ description: "LOJA DO BAIRRO PEDIDO" })],
    [transaction("saved", { description: "Banana para semana", comparisonDescription })],
    [],
    "bank",
  );
  assert.equal(result.candidates[0].description, "Banana para semana");
  assert.ok(result.candidates[0].reasons.some(({ code }) => code === "similarDescription"));
});

test("suggests only a unique match and keeps plausible alternatives for review", () => {
  const [result] = matchStatementRows(
    [row({ detail: "Mônica da Silva" })],
    [
      transaction("far", { date: "2026-11-16", description: "Mônica da Silva" }),
      transaction("exact", { description: "Pix para Monica Silva" }),
      transaction("weak", { date: "2026-11-11" }),
      transaction("already-imported", { hasStatementIdentity: true }),
      transaction("different-cents", { amountCents: -1235 }),
      transaction("same-amount-other-account", { accountId: "other" }),
      transaction("opposite-sign", { amountCents: 1234 }),
    ],
    [],
    "bank",
  );
  assert.equal(result.candidates.map((candidate) => candidate.id).join(), "exact,weak");
  assert.ok(result.candidates[0].confidence >= 85);
  assert.ok(result.candidates[0].confidence - result.candidates[1].confidence >= 10);
});

test("does not assign the same existing entry to two identical CSV rows", () => {
  const results = matchStatementRows(
    [row({ detail: "Loja da Ana" }), row({ line: 2, detail: "Loja da Ana" })],
    [transaction("only-candidate", { description: "Loja da Ana" })],
    [],
    "bank",
  );
  for (const result of results) {
    assert.equal(result.candidates[0].id, "only-candidate");
    assert.ok(result.candidates[0].confidence < 85);
  }
});

test("allows reviewing a prior import when an overlapping CSV lacks an ID and a running balance", () => {
  const [result] = matchStatementRows(
    [row({ detail: "Loja da Ana", canLinkPriorImport: true })],
    [transaction("already-imported", { hasStatementIdentity: true, description: "Loja da Ana" })],
    [],
    "bank",
  );
  assert.equal(result.candidates[0].id, "already-imported");
  assert.ok(result.candidates[0].reasons.some((reason) => reason.code === "linkedElsewhere"));
});

test("caps equally plausible ledger matches even when a description agrees", () => {
  const [result] = matchStatementRows(
    [row({ detail: "Loja da Ana" })],
    [transaction("a", { description: "Loja da Ana" }), transaction("b", { description: "Loja da Ana" })],
    [],
    "bank",
  );
  assert.equal(result.candidates.length, 2);
  assert.ok(result.candidates.every((candidate) => candidate.confidence < 85));
});

test("recognizes aligned runs of three and five amounts in either statement direction", () => {
  for (const length of [3, 5]) {
    const dates = ["2026-11-12", "2026-11-10", "2026-11-08", "2026-11-06", "2026-11-04"].slice(0, length);
    const ledger = dates.map((date, index) => transaction(`entry-${index}`, { date }));
    const descending = dates.map((date, index) => row({ date, line: index + 1 }));
    for (const statement of [descending, [...descending].reverse()]) {
      const results = matchStatementRows(statement, ledger, [], "bank");
      assert.equal(results.length, length);
      for (const [index, result] of results.entries()) {
        const best = result.candidates[0];
        assert.equal(best.id, `entry-${statement[index].line - 1}`);
        assert.ok(best.confidence >= 85);
        assert.ok(best.reasons.some((reason) => reason.code === "consecutive" && reason.count === length));
      }
    }
  }
});

test("does not infer order from repeated indistinguishable same-day amounts", () => {
  const rows = Array.from({ length: 5 }, (_, i) => row({ line: i + 1 }));
  const ledger = rows.map((_, i) => transaction(`copy-${i}`));
  const results = matchStatementRows(rows, ledger, [], "bank");
  assert.ok(results.every(({ candidates }) => candidates[0].confidence < 85));
});

test("reserves a known linked entry and offers an imported standalone transfer counterpart", () => {
  const [linked, unlinked] = matchStatementRows(
    [row({ existingId: "reserved" }), row({ line: 2, detail: "Mercedes da Silva" })],
    [
      transaction("reserved", { description: "Mercedes da Silva" }),
      transaction("opposite", {
        accountId: "savings",
        amountCents: 1234,
        description: "Pix recebido: Mercedes Silva",
        hasStatementIdentity: true,
      }),
      transaction("already-transfer", { accountId: "savings", amountCents: 1234, isTransfer: true }),
      transaction("wrong-sign", { accountId: "savings", amountCents: -1234 }),
    ],
    [],
    "bank",
  );
  assert.equal(linked.candidates.length, 0);
  assert.equal(unlinked.candidates.length, 0);
  assert.equal(unlinked.transferCandidates.map((candidate) => candidate.id).join(), "opposite");
  assert.equal(unlinked.possibleTransfer, true);
});

test("suggests valid categories from mapped labels, matching history or merchant keywords", () => {
  const categories = [
    { id: "travel", name: "Transporte", kind: "DESPESA" },
    { id: "home", name: "Moradia", kind: "DESPESA" },
    { id: "income", name: "Receita", kind: "RECEITA" },
    { id: "health", name: "Saúde", kind: "DESPESA" },
  ];
  const rows = [
    row({ category: "saude", description: "UBER" }),
    row({ description: "PAGAMENTO CARTÃO", detail: "15/11 EDIFÍCIO FLORES" }),
    row({ description: "UBER" }),
    row({ description: "UBER", amountCents: 1234 }),
  ];
  const ledger = [
    transaction("historical", { description: "Edifício Flores", categoryId: "home", date: "2026-10-12" }),
  ];
  const result = matchStatementRows(rows, ledger, categories, "bank");
  assert.equal(result.map((item) => item.suggestedCategoryId ?? "").join(), "health,home,travel,");
});

test("recommends the only same-day entry with the same amount even when names differ", () => {
  const [single, twins] = matchStatementRows(
    [
      row({ description: "Pix recebido", detail: "Fast Gaming Sa", amountCents: 44850, date: "2026-10-13" }),
      row({ line: 2, amountCents: -3500, date: "2026-09-21" }),
    ],
    [
      transaction("salary", { description: "Venda de skin", amountCents: 44850, date: "2026-10-13" }),
      transaction("twin-a", { amountCents: -3500, date: "2026-09-21" }),
      transaction("twin-b", { amountCents: -3500, date: "2026-09-21" }),
    ],
    [],
    "bank",
  );
  assert.equal(single.candidates[0].id, "salary");
  assert.ok(single.candidates[0].confidence >= 85);
  assert.ok(twins.candidates.every((candidate) => candidate.confidence < 85));
});

test("suggests a split when same-day rows add up to one registered entry", () => {
  const results = matchStatementRows(
    [
      row({ line: 1, description: "Pix recebido", amountCents: 75000, date: "2026-09-08" }),
      row({ line: 2, description: "Pix recebido", amountCents: 235895, date: "2026-09-08" }),
      row({ line: 3, description: "Pix enviado", amountCents: -2000, date: "2026-09-08" }),
    ],
    [transaction("salary", { description: "Salário", amountCents: 310895, date: "2026-09-08" })],
    [],
    "bank",
  );
  assert.equal(results[0].split?.lines.join(), "1,2");
  assert.equal(results[1].split?.transactionId, "salary");
  assert.equal(results[2].split, null);
});

test("flags transfers sent to the account owner", () => {
  const [self, family, relative] = matchStatementRows(
    [
      row({ description: "Pix enviado", detail: "David Aquino Queiroz", amountCents: -250000 }),
      row({ line: 2, description: "Pix enviado", detail: "Karina De Aquino Alecrim", amountCents: -50000 }),
      row({ line: 3, description: "Pix recebido", detail: "Adelaidio Alves Queiroz F", amountCents: 17400 }),
    ],
    [],
    [],
    "bank",
    "David Queiroz",
  );
  assert.equal(self.ownTransfer, true);
  assert.equal(family.ownTransfer, false);
  assert.equal(relative.ownTransfer, false);
});
