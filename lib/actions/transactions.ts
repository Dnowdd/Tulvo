"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { parseDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { incrementAccountBalances, transferEntries } from "@/lib/ledger-write";
import { resolveMerchantId } from "@/lib/merchants/data";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { ownedTagIds } from "@/lib/tags";
import { fetchStatementEntries, type StatementEntryDTO, type StatementFilters } from "@/lib/transactions";

export interface TransactionInput {
  accountId: string;
  categoryId: string;
  description: string;
  amount: number;
  kind: "ENTRADA" | "SAIDA";
  date: string;
  merchantId?: string | null;
  tagIds?: string[];
  notes?: string | null;
}

export interface TransferInput {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  date: string;
}

const getErrors = () => getTranslations("extrato.errors");
type ErrorT = Awaited<ReturnType<typeof getErrors>>;

async function entryTagIds(tx: Prisma.TransactionClient, userId: string, ids: string[] | undefined) {
  const t = await getTranslations("tags.errors");
  return ownedTagIds(tx, userId, ids, t("tooMany"), t("notFound"));
}

function parseAmount(value: number, t: ErrorT) {
  if (!Number.isFinite(value) || value <= 0 || value > 999_999_999) throw new Error(t("invalidAmount"));
  return Math.round(value * 100) / 100;
}

function parseDate(value: string, t: ErrorT) {
  try {
    return parseDay(value);
  } catch {
    throw new Error(t("invalidDate"));
  }
}

function parseEntry(input: TransactionInput, t: ErrorT) {
  const description = input.description.trim();
  if (!description || description.length > 80) throw new Error(t("descriptionLength"));
  if (input.kind !== "ENTRADA" && input.kind !== "SAIDA") throw new Error(t("invalidKind"));
  const amount = parseAmount(input.amount, t);
  const date = parseDate(input.date, t);
  return { description, date, signed: input.kind === "ENTRADA" ? amount : -amount };
}

async function preserveDeletedBankIdentities(tx: Prisma.TransactionClient, transactionIds: string[]) {
  const identities = await tx.statementImportIdentity.findMany({
    where: { transactionId: { in: transactionIds }, externalId: { not: null } },
    select: { accountId: true, externalId: true },
  });
  const ignored = identities.flatMap(({ accountId, externalId }) =>
    externalId ? [{ bankAccountId: accountId, externalId }] : [],
  );
  if (ignored.length) await tx.pluggyBankIgnored.createMany({ data: ignored, skipDuplicates: true });
}

export async function createTransaction(input: TransactionInput) {
  const user = await requireUser();
  const t = await getErrors();
  const { description, date, signed } = parseEntry(input, t);
  const notes = input.notes?.trim() || null;
  if (notes && notes.length > 1000) throw new Error(t("notesLength"));

  await prisma.$transaction(async (tx) => {
    const account = await tx.bankAccount.findFirst({
      where: { id: input.accountId, userId: user.id, archivedAt: null },
      select: { id: true },
    });
    if (!account) throw new Error(t("accountNotFound"));

    let categoryId: string | null = null;
    if (input.categoryId) {
      const category = await tx.category.findFirst({
        where: { id: input.categoryId, userId: user.id },
        select: { id: true },
      });
      if (!category) throw new Error(t("categoryNotFound"));
      categoryId = category.id;
    }

    const merchantId = await resolveMerchantId(tx, user.id, input.merchantId, description);
    const tagIds = await entryTagIds(tx, user.id, input.tagIds);
    await tx.transaction.create({
      data: {
        userId: user.id,
        accountId: account.id,
        categoryId,
        merchantId,
        description,
        notes,
        amount: signed,
        date,
        kind: input.kind,
        tags: { connect: tagIds.map((id) => ({ id })) },
      },
    });
    await tx.bankAccount.update({ where: { id: account.id }, data: { balance: { increment: signed } } });
  });

  revalidatePath("/", "layout");
}

export async function updateTransaction(id: string, input: TransactionInput) {
  const user = await requireUser();
  const t = await getErrors();
  const { description, date, signed } = parseEntry(input, t);

  await prisma.$transaction(async (tx) => {
    const target = await tx.transaction.findFirst({
      where: { id, userId: user.id },
      include: { cofrinhoMovement: { select: { id: true } } },
    });
    if (!target) throw new Error(t("entryNotFound"));
    if (target.cofrinhoMovement) throw new Error(t("cofrinhoMovement"));
    if (target.transferGroupId) throw new Error(t("transferNotEditable"));

    const account = await tx.bankAccount.findFirst({
      where: { id: input.accountId, userId: user.id, archivedAt: null },
      select: { id: true },
    });
    if (!account) throw new Error(t("accountNotFound"));

    let categoryId: string | null = null;
    if (input.categoryId) {
      const category = await tx.category.findFirst({
        where: { id: input.categoryId, userId: user.id },
        select: { id: true },
      });
      if (!category) throw new Error(t("categoryNotFound"));
      categoryId = category.id;
    }

    const merchantId =
      input.merchantId === undefined
        ? target.merchantId
        : await resolveMerchantId(tx, user.id, input.merchantId, description);
    if (target.accountId !== account.id) {
      await preserveDeletedBankIdentities(tx, [target.id]);
      await tx.statementImportIdentity.deleteMany({ where: { transactionId: target.id } });
    }
    await tx.bankAccount.update({ where: { id: target.accountId }, data: { balance: { decrement: target.amount } } });
    await tx.bankAccount.update({ where: { id: account.id }, data: { balance: { increment: signed } } });
    const tags =
      input.tagIds === undefined
        ? undefined
        : { set: (await entryTagIds(tx, user.id, input.tagIds)).map((tagId) => ({ id: tagId })) };
    await tx.transaction.update({
      where: { id: target.id },
      data: {
        accountId: account.id,
        categoryId,
        merchantId,
        description,
        amount: signed,
        date,
        kind: input.kind,
        tags,
      },
    });
  });

  revalidatePath("/", "layout");
}

export async function loadStatementPage(filters: StatementFilters, skip: number): Promise<StatementEntryDTO[]> {
  const user = await requireUser();
  return fetchStatementEntries(user.id, filters, skip, await getLocale());
}

export async function createTransfer(input: TransferInput) {
  const user = await requireUser();
  const t = await getErrors();
  if (input.fromAccountId === input.toAccountId) throw new Error(t("differentAccounts"));
  const amount = parseAmount(input.amount, t);
  const date = parseDate(input.date, t);

  await prisma.$transaction(async (tx) => {
    const accounts = await tx.bankAccount.findMany({
      where: { id: { in: [input.fromAccountId, input.toAccountId] }, userId: user.id, archivedAt: null },
      select: { id: true, name: true },
    });
    const from = accounts.find((a) => a.id === input.fromAccountId);
    const to = accounts.find((a) => a.id === input.toAccountId);
    if (!from || !to) throw new Error(t("accountNotFound"));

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

function transferSides(targetAccountId: string, input: TransferInput, t: ErrorT) {
  if (input.fromAccountId === input.toAccountId) throw new Error(t("differentAccounts"));
  if (targetAccountId !== input.fromAccountId && targetAccountId !== input.toAccountId) {
    throw new Error(t("wrongSide"));
  }
  const outgoing = targetAccountId === input.fromAccountId;
  return { outgoing, otherAccountId: outgoing ? input.toAccountId : input.fromAccountId };
}

export async function listTransferCounterparts(id: string, input: TransferInput): Promise<TransferCounterpart[]> {
  const user = await requireUser();
  const t = await getErrors();
  const amount = parseAmount(input.amount, t);
  const date = parseDate(input.date, t);
  const target = await prisma.transaction.findFirst({ where: { id, userId: user.id }, select: { accountId: true } });
  if (!target) throw new Error(t("entryNotFound"));
  const { outgoing, otherAccountId } = transferSides(target.accountId, input, t);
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
  const t = await getErrors();
  const amount = parseAmount(input.amount, t);
  const date = parseDate(input.date, t);

  await prisma.$transaction(async (tx) => {
    const target = await tx.transaction.findFirst({
      where: { id, userId: user.id },
      include: { cofrinhoMovement: { select: { id: true } } },
    });
    if (!target) throw new Error(t("entryNotFound"));
    if (target.cofrinhoMovement) throw new Error(t("cofrinhoMovement"));
    if (target.transferGroupId) throw new Error(t("alreadyTransfer"));
    const { outgoing, otherAccountId } = transferSides(target.accountId, input, t);

    const accounts = await tx.bankAccount.findMany({
      where: { id: { in: [input.fromAccountId, input.toAccountId] }, userId: user.id, archivedAt: null },
      select: { id: true, name: true },
    });
    const from = accounts.find((a) => a.id === input.fromAccountId);
    const to = accounts.find((a) => a.id === input.toAccountId);
    if (!from || !to) throw new Error(t("accountNotFound"));

    const counterpart = input.counterpartId
      ? await tx.transaction.findFirst({
          where: {
            ...counterpartWhere(user.id, otherAccountId, outgoing ? amount : -amount, date),
            id: input.counterpartId,
          },
        })
      : null;
    if (input.counterpartId && (!counterpart || counterpart.id === target.id)) {
      throw new Error(t("counterpartUnavailable"));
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
  const t = await getErrors();

  await prisma.$transaction(async (tx) => {
    const target = await tx.transaction.findFirst({
      where: { id, userId: user.id },
      include: { cofrinhoMovement: { select: { id: true } } },
    });
    if (!target) throw new Error(t("entryNotFound"));
    if (target.cofrinhoMovement) throw new Error(t("cofrinhoMovement"));

    const legs = target.transferGroupId
      ? await tx.transaction.findMany({ where: { transferGroupId: target.transferGroupId, userId: user.id } })
      : [target];

    for (const leg of legs) {
      await tx.bankAccount.update({ where: { id: leg.accountId }, data: { balance: { decrement: leg.amount } } });
    }
    const transactionIds = legs.map((leg) => leg.id);
    await preserveDeletedBankIdentities(tx, transactionIds);
    await tx.transaction.deleteMany({ where: { id: { in: transactionIds } } });
  });

  revalidatePath("/", "layout");
}
