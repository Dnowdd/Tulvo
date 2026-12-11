"use server";

import { revalidatePath } from "next/cache";
import { parseDay } from "@/lib/dates";
import { incrementAccountBalances, transferEntries } from "@/lib/ledger-write";
import { resolveMerchantId } from "@/lib/merchants/data";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { fetchStatementEntries, type StatementEntryDTO, type StatementFilters } from "@/lib/transactions";

export interface TransactionInput {
  accountId: string;
  categoryId: string;
  description: string;
  amount: number;
  kind: "ENTRADA" | "SAIDA";
  date: string;
  merchantId?: string | null;
}

export interface TransferInput {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  date: string;
}

function parseAmount(value: number) {
  if (!Number.isFinite(value) || value <= 0 || value > 999_999_999) throw new Error("Valor inválido.");
  return Math.round(value * 100) / 100;
}

export async function createTransaction(input: TransactionInput) {
  const user = await requireUser();
  const description = input.description.trim();
  if (!description || description.length > 80) throw new Error("A descrição deve ter entre 1 e 80 caracteres.");
  if (input.kind !== "ENTRADA" && input.kind !== "SAIDA") throw new Error("Tipo de lançamento inválido.");
  const amount = parseAmount(input.amount);
  const date = parseDay(input.date);
  const signed = input.kind === "ENTRADA" ? amount : -amount;

  await prisma.$transaction(async (tx) => {
    const account = await tx.bankAccount.findFirst({
      where: { id: input.accountId, userId: user.id, archivedAt: null },
      select: { id: true },
    });
    if (!account) throw new Error("Conta não encontrada.");

    let categoryId: string | null = null;
    if (input.categoryId) {
      const category = await tx.category.findFirst({
        where: { id: input.categoryId, userId: user.id },
        select: { id: true },
      });
      if (!category) throw new Error("Categoria não encontrada.");
      categoryId = category.id;
    }

    const merchantId = await resolveMerchantId(tx, user.id, input.merchantId, description);
    await tx.transaction.create({
      data: {
        userId: user.id,
        accountId: account.id,
        categoryId,
        merchantId,
        description,
        amount: signed,
        date,
        kind: input.kind,
      },
    });
    await tx.bankAccount.update({ where: { id: account.id }, data: { balance: { increment: signed } } });
  });

  revalidatePath("/", "layout");
}

export async function updateTransaction(id: string, input: TransactionInput) {
  const user = await requireUser();
  const description = input.description.trim();
  if (!description || description.length > 80) throw new Error("A descrição deve ter entre 1 e 80 caracteres.");
  if (input.kind !== "ENTRADA" && input.kind !== "SAIDA") throw new Error("Tipo de lançamento inválido.");
  const amount = parseAmount(input.amount);
  const date = parseDay(input.date);
  const signed = input.kind === "ENTRADA" ? amount : -amount;

  await prisma.$transaction(async (tx) => {
    const target = await tx.transaction.findFirst({
      where: { id, userId: user.id },
      include: { cofrinhoMovement: { select: { id: true } } },
    });
    if (!target) throw new Error("Lançamento não encontrado.");
    if (target.cofrinhoMovement) throw new Error("Edite ou exclua esta movimentação pelo extrato do cofrinho.");
    if (target.transferGroupId) throw new Error("Transferências não podem ser editadas — exclua e refaça.");

    const account = await tx.bankAccount.findFirst({
      where: { id: input.accountId, userId: user.id, archivedAt: null },
      select: { id: true },
    });
    if (!account) throw new Error("Conta não encontrada.");

    let categoryId: string | null = null;
    if (input.categoryId) {
      const category = await tx.category.findFirst({
        where: { id: input.categoryId, userId: user.id },
        select: { id: true },
      });
      if (!category) throw new Error("Categoria não encontrada.");
      categoryId = category.id;
    }

    const merchantId =
      input.merchantId === undefined
        ? target.merchantId
        : await resolveMerchantId(tx, user.id, input.merchantId, description);
    await tx.bankAccount.update({ where: { id: target.accountId }, data: { balance: { decrement: target.amount } } });
    await tx.bankAccount.update({ where: { id: account.id }, data: { balance: { increment: signed } } });
    await tx.transaction.update({
      where: { id: target.id },
      data: { accountId: account.id, categoryId, merchantId, description, amount: signed, date, kind: input.kind },
    });
  });

  revalidatePath("/", "layout");
}

export async function loadStatementPage(filters: StatementFilters, skip: number): Promise<StatementEntryDTO[]> {
  const user = await requireUser();
  return fetchStatementEntries(user.id, filters, skip);
}

export async function createTransfer(input: TransferInput) {
  const user = await requireUser();
  if (input.fromAccountId === input.toAccountId) throw new Error("Escolha contas diferentes para transferir.");
  const amount = parseAmount(input.amount);
  const date = parseDay(input.date);

  await prisma.$transaction(async (tx) => {
    const accounts = await tx.bankAccount.findMany({
      where: { id: { in: [input.fromAccountId, input.toAccountId] }, userId: user.id, archivedAt: null },
      select: { id: true, name: true },
    });
    const from = accounts.find((a) => a.id === input.fromAccountId);
    const to = accounts.find((a) => a.id === input.toAccountId);
    if (!from || !to) throw new Error("Conta não encontrada.");

    const { incoming, outgoing } = transferEntries(user.id, from, to, date, amount);
    await tx.transaction.createMany({ data: [outgoing, incoming] });
    await incrementAccountBalances(
      tx,
      new Map([
        [from.id, -amount],
        [to.id, amount],
      ]),
    );
  });

  revalidatePath("/", "layout");
}

export interface ConvertToTransferInput extends TransferInput {
  counterpartId?: string;
}

export interface TransferCounterpart {
  id: string;
  description: string;
  date: string;
  amount: number;
}

const COUNTERPART_WINDOW_MS = 3 * 86_400_000;

function counterpartWhere(userId: string, accountId: string, signed: number, date: Date) {
  return {
    userId,
    accountId,
    amount: signed,
    transferGroupId: null,
    cofrinhoMovement: { is: null },
    kind: { not: "MOVIMENTACAO" as const },
    date: {
      gte: new Date(date.getTime() - COUNTERPART_WINDOW_MS),
      lte: new Date(date.getTime() + COUNTERPART_WINDOW_MS),
    },
  };
}

function transferSides(targetAccountId: string, input: TransferInput) {
  if (input.fromAccountId === input.toAccountId) throw new Error("Escolha contas diferentes para transferir.");
  if (targetAccountId !== input.fromAccountId && targetAccountId !== input.toAccountId) {
    throw new Error("O lançamento precisa ficar em uma das contas da transferência.");
  }
  const outgoing = targetAccountId === input.fromAccountId;
  return { outgoing, otherAccountId: outgoing ? input.toAccountId : input.fromAccountId };
}

export async function listTransferCounterparts(id: string, input: TransferInput): Promise<TransferCounterpart[]> {
  const user = await requireUser();
  const amount = parseAmount(input.amount);
  const date = parseDay(input.date);
  const target = await prisma.transaction.findFirst({ where: { id, userId: user.id }, select: { accountId: true } });
  if (!target) throw new Error("Lançamento não encontrado.");
  const { outgoing, otherAccountId } = transferSides(target.accountId, input);
  const rows = await prisma.transaction.findMany({
    where: { ...counterpartWhere(user.id, otherAccountId, outgoing ? amount : -amount, date), id: { not: id } },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    take: 10,
    select: { id: true, description: true, date: true, amount: true },
  });
  return rows.map((row) => ({
    id: row.id,
    description: row.description,
    date: row.date.toISOString().slice(0, 10),
    amount: row.amount.toNumber(),
  }));
}

export async function convertToTransfer(id: string, input: ConvertToTransferInput) {
  const user = await requireUser();
  const amount = parseAmount(input.amount);
  const date = parseDay(input.date);

  await prisma.$transaction(async (tx) => {
    const target = await tx.transaction.findFirst({
      where: { id, userId: user.id },
      include: { cofrinhoMovement: { select: { id: true } } },
    });
    if (!target) throw new Error("Lançamento não encontrado.");
    if (target.cofrinhoMovement) throw new Error("Edite ou exclua esta movimentação pelo extrato do cofrinho.");
    if (target.transferGroupId) throw new Error("Este lançamento já é uma transferência.");
    const { outgoing, otherAccountId } = transferSides(target.accountId, input);

    const accounts = await tx.bankAccount.findMany({
      where: { id: { in: [input.fromAccountId, input.toAccountId] }, userId: user.id, archivedAt: null },
      select: { id: true, name: true },
    });
    const from = accounts.find((a) => a.id === input.fromAccountId);
    const to = accounts.find((a) => a.id === input.toAccountId);
    if (!from || !to) throw new Error("Conta não encontrada.");

    const counterpart = input.counterpartId
      ? await tx.transaction.findFirst({
          where: {
            ...counterpartWhere(user.id, otherAccountId, outgoing ? amount : -amount, date),
            id: input.counterpartId,
          },
        })
      : null;
    if (input.counterpartId && (!counterpart || counterpart.id === target.id)) {
      throw new Error("O lançamento escolhido na outra conta não está mais disponível.");
    }

    const legs = transferEntries(user.id, from, to, date, amount);
    const kept = outgoing ? legs.outgoing : legs.incoming;
    const other = outgoing ? legs.incoming : legs.outgoing;
    const reverts = new Map<string, number>([[target.accountId, -target.amount.toNumber()]]);
    if (counterpart) reverts.set(otherAccountId, (reverts.get(otherAccountId) ?? 0) - counterpart.amount.toNumber());
    reverts.set(from.id, (reverts.get(from.id) ?? 0) - amount);
    reverts.set(to.id, (reverts.get(to.id) ?? 0) + amount);

    const legData = (leg: typeof kept) => ({
      amount: leg.amount,
      date: leg.date,
      description: leg.description,
      kind: leg.kind,
      transferGroupId: leg.transferGroupId,
      categoryId: null,
    });
    await tx.transaction.update({ where: { id: target.id }, data: legData(kept) });
    if (counterpart) await tx.transaction.update({ where: { id: counterpart.id }, data: legData(other) });
    else await tx.transaction.create({ data: other });
    await incrementAccountBalances(
      tx,
      new Map([...reverts].map(([key, value]) => [key, Math.round(value * 100) / 100])),
    );
  });

  revalidatePath("/", "layout");
}

export async function deleteTransaction(id: string) {
  const user = await requireUser();

  await prisma.$transaction(async (tx) => {
    const target = await tx.transaction.findFirst({
      where: { id, userId: user.id },
      include: { cofrinhoMovement: { select: { id: true } } },
    });
    if (!target) throw new Error("Lançamento não encontrado.");
    if (target.cofrinhoMovement) throw new Error("Edite ou exclua esta movimentação pelo extrato do cofrinho.");

    const legs = target.transferGroupId
      ? await tx.transaction.findMany({ where: { transferGroupId: target.transferGroupId, userId: user.id } })
      : [target];

    for (const leg of legs) {
      await tx.bankAccount.update({ where: { id: leg.accountId }, data: { balance: { decrement: leg.amount } } });
    }
    await tx.transaction.deleteMany({ where: { id: { in: legs.map((leg) => leg.id) } } });
  });

  revalidatePath("/", "layout");
}
