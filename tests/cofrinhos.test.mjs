import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { createTranslator } from "use-intl/core";
import ts from "typescript";

function loadModule(path, dependencies = {}) {
  const source = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  vm.runInNewContext(
    outputText,
    {
      exports,
      require(name) {
        if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
        return dependencies[name];
      },
      Date,
    },
    { filename: path },
  );
  return exports;
}

const messagesDir = new URL("../messages/pt-BR/", import.meta.url);
const messages = Object.fromEntries(
  readdirSync(messagesDir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => [file.slice(0, -5), JSON.parse(readFileSync(new URL(file, messagesDir), "utf8"))]),
);
const intl = {
  async getTranslations(input) {
    const namespace = typeof input === "string" ? input : input?.namespace;
    return createTranslator({ locale: "pt-BR", messages, namespace });
  },
  async getLocale() {
    return "pt-BR";
  },
};

const types = loadModule("lib/cofrinho-types.ts");
const dates = loadModule("lib/dates.ts");
const ledgerWrite = loadModule("lib/ledger-write.ts", { "node:crypto": { randomUUID } });
const decimal = (value) => ({ toNumber: () => value });
const rounded = (value) => Math.round(value * 100) / 100;
const apply = (value, update) =>
  typeof update === "number"
    ? update
    : rounded(
        value +
          (update.increment ?? 0) -
          (typeof update.decrement === "object" ? update.decrement.toNumber() : (update.decrement ?? 0)),
      );

function setup({
  balance = 100,
  grossOffset = 0,
  accountBalance = 1000,
  movements = [],
  owner = "user",
  fail = null,
} = {}) {
  let state = {
    box: { id: "box", userId: owner, name: "Reserva", balance, grossOffset, archivedAt: null },
    account: { id: "account", userId: "user", balance: accountBalance, archivedAt: null },
    movements,
    transactions: movements
      .filter((row) => row.transactionId)
      .map((row) => ({
        id: row.transactionId,
        accountId: "account",
        userId: owner,
        amount: -types.cofrinhoMovementDelta(row.kind, row.amount),
      })),
  };
  const prisma = {
    async $transaction(callback, options) {
      if (fail === "conflict") throw { code: "P2034" };
      const draft = structuredClone(state);
      const check = (row, where) =>
        row &&
        (!where.id || where.id === row.id) &&
        (!where.userId || where.userId === row.userId) &&
        (!Object.hasOwn(where, "archivedAt") || row.archivedAt === where.archivedAt);
      const hydrate = (row) =>
        row
          ? {
              ...row,
              ...(Object.hasOwn(row, "balance") ? { balance: decimal(row.balance) } : {}),
              ...(Object.hasOwn(row, "grossOffset") ? { grossOffset: decimal(row.grossOffset) } : {}),
              ...(Object.hasOwn(row, "amount") ? { amount: decimal(row.amount) } : {}),
            }
          : null;
      const tx = {
        cofrinho: {
          async findFirst({ where }) {
            return check(draft.box, where) ? hydrate(draft.box) : null;
          },
          async update({ data }) {
            if (data.balance !== undefined) draft.box.balance = apply(draft.box.balance, data.balance);
            if (data.grossOffset !== undefined) draft.box.grossOffset = data.grossOffset;
            if (data.archivedAt) draft.box.archivedAt = data.archivedAt;
          },
        },
        bankAccount: {
          async findFirst({ where }) {
            return check(draft.account, where) ? hydrate(draft.account) : null;
          },
          async update({ data }) {
            if (fail === "account") throw new Error("Conta indisponível");
            draft.account.balance = apply(draft.account.balance, data.balance);
          },
        },
        cofrinhoMovement: {
          async findFirst({ where }) {
            return check(draft.box, where.cofrinho)
              ? hydrate(draft.movements.find((row) => row.id === where.id))
              : null;
          },
          async create({ data }) {
            if (fail === "movement") throw new Error("Falha no movimento");
            const row = { id: `m${draft.movements.length + 1}`, transactionId: null, ...data };
            draft.movements.push(row);
            return row;
          },
          async update({ where, data }) {
            Object.assign(
              draft.movements.find((row) => row.id === where.id),
              data,
            );
          },
          async delete({ where }) {
            draft.movements = draft.movements.filter((row) => row.id !== where.id);
          },
        },
        transaction: {
          async create({ data }) {
            const row = { id: `t${draft.transactions.length + 1}`, ...data };
            draft.transactions.push(row);
            return row;
          },
          async findUnique({ where }) {
            return hydrate(draft.transactions.find((row) => row.id === where.id));
          },
          async findFirst({ where }) {
            const row = draft.transactions.find((row) => check(row, where));
            return row
              ? {
                  ...hydrate(row),
                  cofrinhoMovement: draft.movements.find((movement) => movement.transactionId === row.id) ?? null,
                }
              : null;
          },
          async update({ where, data }) {
            const row = draft.transactions.find((row) => row.id === where.id);
            row.amount = apply(row.amount, data.amount);
            row.date = data.date;
          },
          async delete({ where }) {
            draft.transactions = draft.transactions.filter((row) => row.id !== where.id);
          },
        },
      };
      const result = await callback(tx);
      assert.equal(options?.isolationLevel, "Serializable");
      state = draft;
      return result;
    },
  };
  const dependencies = {
    "next/cache": { revalidatePath() {} },
    "next-intl/server": intl,
    "@/lib/cofrinho-types": types,
    "@/lib/cofrinhos": {},
    "@/lib/dates": dates,
    "@/lib/prisma": { prisma },
    "@/lib/session": { requireUser: async () => ({ id: "user" }) },
  };
  return {
    actions: loadModule("lib/actions/cofrinhos.ts", dependencies),
    transactions: loadModule("lib/actions/transactions.ts", {
      ...dependencies,
      "@/lib/ledger-write": ledgerWrite,
      "@/lib/merchants/data": { resolveMerchantId: async (_tx, _user, merchantId) => merchantId ?? null },
      "@/lib/transactions": {},
      "@/lib/tags": { ownedTagIds: async () => [] },
    }),
    state: () => state,
  };
}

const movement = (kind, amount, linked = false) => ({
  id: "movement",
  cofrinhoId: "box",
  kind,
  amount,
  transactionId: linked ? "linked" : null,
  date: "2026-10-09",
});
const day = "2026-10-09";

test("rendimento só aumenta o cofrinho e fica separado de transferências", async () => {
  const { actions, state } = setup();
  await actions.recordCofrinhoYield("box", 2.35, day);
  assert.equal(state().box.balance, 102.35);
  assert.equal(state().account.balance, 1000);
  assert.equal(state().transactions.length, 0);
  assert.equal(state().movements[0].kind, "RENDIMENTO");
});

for (const target of [125.73, 20.1, 0]) {
  test(`ajustar saldo para ${target} registra delta e exclusão restaura saldo`, async () => {
    const { actions, state } = setup();
    await actions.adjustCofrinhoBalance("box", target, day, 100);
    assert.equal(state().box.balance, target);
    assert.equal(state().movements[0].amount, rounded(target - 100));
    assert.equal(state().account.balance, 1000);
    assert.equal(state().transactions.length, 0);
    await actions.deleteCofrinhoMovement(state().movements[0].id);
    assert.equal(state().box.balance, 100);
    assert.equal(state().movements.length, 0);
  });
}

test("ajuste recusa saldo desatualizado, negativo e alteração sem diferença", async () => {
  const { actions, state } = setup();
  await assert.rejects(actions.adjustCofrinhoBalance("box", 130, day, 99), /saldo mudou/);
  await assert.rejects(actions.adjustCofrinhoBalance("box", -1, day, 100), /inválido/);
  await assert.rejects(actions.adjustCofrinhoBalance("box", 100, day, 100), /diferente/);
  assert.equal(state().box.balance, 100);
  assert.equal(state().movements.length, 0);
});

test("saldo bruto ajusta só a diferença sem gerar movimento quando o líquido não muda", async () => {
  const { actions, state } = setup();
  await actions.adjustCofrinhoBalance("box", 100, day, 100, 112.4);
  assert.equal(state().box.balance, 100);
  assert.equal(state().box.grossOffset, 12.4);
  assert.equal(state().movements.length, 0);
  await assert.rejects(actions.adjustCofrinhoBalance("box", 100, day, 100, 112.4), /diferente/);
  await assert.rejects(actions.adjustCofrinhoBalance("box", 100, day, 100, 99.99), /bruto não pode ser menor/);
});

test("ajuste com bruto altera líquido e diferença juntos", async () => {
  const { actions, state } = setup({ grossOffset: 5 });
  await actions.adjustCofrinhoBalance("box", 120, day, 100, 130);
  assert.equal(state().box.balance, 120);
  assert.equal(state().box.grossOffset, 10);
  assert.equal(state().movements[0].amount, 20);
});

test("resgate reduz a diferença bruta proporcionalmente e zera ao esvaziar", async () => {
  const { actions, state } = setup({ grossOffset: 10 });
  await actions.guardarCofrinho("box", 100, "account", day);
  assert.equal(state().box.grossOffset, 10);
  await actions.resgatarCofrinho("box", 50, "account", day);
  assert.equal(state().box.grossOffset, 7.5);
  await actions.resgatarCofrinho("box", 150, "account", day);
  assert.equal(state().box.balance, 0);
  assert.equal(state().box.grossOffset, 0);
});

test("guardar e resgatar preservam o total entre conta e cofrinho", async () => {
  const { actions, state } = setup();
  await actions.guardarCofrinho("box", 25.01, "account", day);
  assert.equal(state().box.balance, 125.01);
  assert.equal(state().account.balance, 974.99);
  await actions.resgatarCofrinho("box", 50, "account", day);
  assert.equal(state().box.balance, 75.01);
  assert.equal(state().account.balance, 1024.99);
  await actions.deleteCofrinhoMovement(state().movements[1].id);
  await actions.deleteCofrinhoMovement(state().movements[0].id);
  assert.equal(state().box.balance, 100);
  assert.equal(state().account.balance, 1000);
});

for (const kind of ["GUARDAR", "RESGATAR"]) {
  test(`editar ${kind} corrige conta e cofrinho em sentidos opostos`, async () => {
    const { actions, state } = setup({ movements: [movement(kind, 10, true)] });
    await actions.updateCofrinhoMovement("movement", 15.25, day);
    const delta = kind === "GUARDAR" ? 5.25 : -5.25;
    assert.equal(state().box.balance, 100 + delta);
    assert.equal(state().account.balance, 1000 - delta);
    assert.equal(state().transactions[0].amount, kind === "GUARDAR" ? -15.25 : 15.25);
  });
}

test("editar rendimento não movimenta conta e excluir reverte rendimento", async () => {
  const { actions, state } = setup({ movements: [movement("RENDIMENTO", 10)] });
  await actions.updateCofrinhoMovement("movement", 12.99, day);
  assert.equal(state().box.balance, 102.99);
  assert.equal(state().account.balance, 1000);
  await actions.deleteCofrinhoMovement("movement");
  assert.equal(state().box.balance, 90);
  assert.equal(state().account.balance, 1000);
});

test("ajuste histórico exige novo registro para correção", async () => {
  const { actions } = setup({ movements: [movement("AJUSTE", -10)] });
  await assert.rejects(actions.updateCofrinhoMovement("movement", 20, day), /novo ajuste/);
});

test("resgate, edição e exclusão não podem deixar saldo negativo", async () => {
  const { actions, state } = setup({ balance: 1, movements: [movement("RENDIMENTO", 10)] });
  await assert.rejects(actions.resgatarCofrinho("box", 2, "account", day), /maior que/);
  await assert.rejects(actions.updateCofrinhoMovement("movement", 1, day), /negativo/);
  await assert.rejects(actions.deleteCofrinhoMovement("movement"), /negativo/);
  assert.equal(state().box.balance, 1);
  assert.equal(state().movements[0].amount, 10);
});

test("valida datas reais e valores finitos antes de gravar", async () => {
  const { actions, state } = setup();
  for (const date of ["2026-02-30", "2026-13-01", "inválida", ""])
    await assert.rejects(actions.recordCofrinhoYield("box", 10, date), /Data inválida/);
  for (const amount of [NaN, Infinity, 0, -1, 0.001])
    await assert.rejects(actions.recordCofrinhoYield("box", amount, day), /inválido/);
  assert.equal(state().movements.length, 0);
});

test("ações não acessam cofrinho de outro usuário", async () => {
  const { actions, state } = setup({ owner: "other", movements: [movement("GUARDAR", 10, true)] });
  await assert.rejects(actions.recordCofrinhoYield("box", 10, day), /não encontrado/);
  await assert.rejects(actions.adjustCofrinhoBalance("box", 10, day, 100), /não encontrado/);
  await assert.rejects(actions.updateCofrinhoMovement("movement", 20, day), /não encontrado/);
  await assert.rejects(actions.deleteCofrinhoMovement("movement"), /não encontrado/);
  assert.equal(state().box.balance, 100);
});

test("transação reverte todas as alterações se gravar movimento ou conta falhar", async () => {
  for (const fail of ["account", "movement"]) {
    const { actions, state } = setup({ fail });
    await assert.rejects(actions.guardarCofrinho("box", 20, "account", day));
    assert.equal(state().box.balance, 100);
    assert.equal(state().account.balance, 1000);
    assert.equal(state().transactions.length, 0);
    assert.equal(state().movements.length, 0);
  }
});

test("conflito serializável pede atualização sem repetir gravação", async () => {
  const { actions, state } = setup({ fail: "conflict" });
  await assert.rejects(actions.recordCofrinhoYield("box", 10, day), /outra operação/);
  assert.equal(state().movements.length, 0);
});

test("extrato genérico não edita nem exclui transferência de cofrinho", async () => {
  const { transactions, state } = setup({ movements: [movement("GUARDAR", 10, true)] });
  await assert.rejects(transactions.deleteTransaction("linked"), /extrato do cofrinho/);
  await assert.rejects(
    transactions.updateTransaction("linked", {
      accountId: "account",
      categoryId: "",
      description: "Tentativa",
      kind: "ENTRADA",
      amount: 50,
      date: day,
    }),
    /extrato do cofrinho/,
  );
  assert.equal(state().transactions.length, 1);
  assert.equal(state().account.balance, 1000);
});

test("arquivamento exige saldo zerado", async () => {
  const filled = setup();
  await assert.rejects(filled.actions.archiveCofrinho("box"), /Resgate todo/);
  const empty = setup({ balance: 0 });
  await empty.actions.archiveCofrinho("box");
  assert.ok(empty.state().box.archivedAt);
});

test("extrato reconstrói saldos com ajustes assinados e saldo legado", async () => {
  const movements = [
    movement("AJUSTE", -5),
    movement("RENDIMENTO", 3),
    movement("RESGATAR", 8),
    movement("GUARDAR", 20),
  ].map((row) => ({ ...row, amount: decimal(row.amount), date: new Date(day) }));
  const data = loadModule("lib/cofrinhos.ts", {
    "next-intl/server": intl,
    "@/lib/cofrinho-types": types,
    "@/lib/dates": dates,
    "@/lib/prisma": {
      prisma: {
        async $transaction(callback, options) {
          assert.equal(options.isolationLevel, "RepeatableRead");
          return callback(this);
        },
        cofrinho: {
          async findFirst({ where, select }) {
            assert.equal(where.userId, "user");
            assert.equal(select.movements.orderBy.length, 3);
            return { balance: decimal(110), movements };
          },
        },
      },
    },
  });
  const rows = await data.getCofrinhoMovements("box", "user");
  assert.deepEqual(
    Array.from(rows, (row) => row.balanceAfter),
    [110, 115, 112, 120],
  );
});

test("resumo usa rendimentos reais e não conta ajustes positivos como rendimento", async () => {
  const data = loadModule("lib/cofrinhos.ts", {
    "next-intl/server": intl,
    "@/lib/cofrinho-types": types,
    "@/lib/dates": dates,
    "@/lib/prisma": {
      prisma: {
        async $transaction(callback, options) {
          assert.equal(options.isolationLevel, "RepeatableRead");
          return callback(this);
        },
        cofrinho: {
          async findMany({ where }) {
            assert.equal(where.userId, "user");
            assert.equal(where.archivedAt, null);
            return [
              {
                id: "box",
                name: "Reserva",
                balance: decimal(150),
                grossOffset: decimal(12.5),
                target: decimal(1000),
                goal: null,
                icon: "coin",
                hue: 256,
              },
            ];
          },
        },
        cofrinhoMovement: {
          async groupBy({ where }) {
            assert.equal(where.kind, undefined);
            return [
              { cofrinhoId: "box", kind: "GUARDAR", _sum: { amount: decimal(100) }, _count: { _all: 1 } },
              { cofrinhoId: "box", kind: "RENDIMENTO", _sum: { amount: decimal(5) }, _count: { _all: 2 } },
              { cofrinhoId: "box", kind: "AJUSTE", _sum: { amount: decimal(45) }, _count: { _all: 1 } },
            ];
          },
        },
      },
    },
  });
  const summary = await data.getCofrinhos("user");
  assert.equal(summary.total, 150);
  assert.equal(summary.cofrinhos[0].grossBalance, 162.5);
  assert.equal(summary.grossTotal, 162.5);
  assert.equal(summary.recordedYield, 5);
  assert.equal(summary.cofrinhos[0].movementCount, 4);
  assert.equal(summary.cofrinhos[0].pct, 15);
});
