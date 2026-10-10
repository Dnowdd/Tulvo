"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { parseDay } from "@/lib/dates";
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

    await tx.transaction.create({
      data: {
        userId: user.id,
        accountId: account.id,
        categoryId,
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

    await tx.bankAccount.update({ where: { id: target.accountId }, data: { balance: { decrement: target.amount } } });
    await tx.bankAccount.update({ where: { id: account.id }, data: { balance: { increment: signed } } });
    await tx.transaction.update({
      where: { id: target.id },
      data: { accountId: account.id, categoryId, description, amount: signed, date, kind: input.kind },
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

    const transferGroupId = randomUUID();
    const description = `Transferência: ${from.name} → ${to.name}`;
    await tx.transaction.createMany({
      data: [
        {
          userId: user.id,
          accountId: from.id,
          description,
          amount: -amount,
          date,
          kind: "MOVIMENTACAO",
          transferGroupId,
        },
        { userId: user.id, accountId: to.id, description, amount, date, kind: "MOVIMENTACAO", transferGroupId },
      ],
    });
    await tx.bankAccount.update({ where: { id: from.id }, data: { balance: { decrement: amount } } });
    await tx.bankAccount.update({ where: { id: to.id }, data: { balance: { increment: amount } } });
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
