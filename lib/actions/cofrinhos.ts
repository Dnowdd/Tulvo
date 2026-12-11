"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import type { BoxIconName } from "@/components/ui/BoxIcon";
import { COFRINHO_ICONS, cofrinhoMovementDelta } from "@/lib/cofrinho-types";
import { getCofrinhoMovements } from "@/lib/cofrinhos";
import { todayUtc } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export async function getCofrinhoMovementsAction(cofrinhoId: string) {
  const user = await requireUser();
  return getCofrinhoMovements(cofrinhoId, user.id);
}

export interface CofrinhoInput {
  name: string;
  target: number | null;
  rule: string;
  icon: BoxIconName;
  hue: number;
}

type AmountLabel = "value" | "target" | "yield" | "newBalance" | "previousBalance" | "grossBalance";

async function errors() {
  return getTranslations("cofrinhos.errors");
}

async function parseAmount(value: number, label: AmountLabel = "value", min = 0.01, max = 999_999_999) {
  if (!Number.isFinite(value) || value < min || value > max) {
    const t = await errors();
    throw new Error(t("invalidAmount", { label: t(`labels.${label}`) }));
  }
  return Math.round(value * 100) / 100;
}

async function parseDate(value?: string) {
  if (value === undefined) return todayUtc();
  const invalid = async () => new Error((await getTranslations("common.errors"))("invalidDate"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw await invalid();
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw await invalid();
  return date;
}

async function normalize(input: CofrinhoInput) {
  const t = await errors();
  const name = input.name.trim();
  if (!name || name.length > 60) throw new Error(t("invalidName"));
  const icon = COFRINHO_ICONS.includes(input.icon) ? input.icon : "coin";
  const rule = input.rule.trim().slice(0, 60) || null;
  const target = input.target != null ? await parseAmount(input.target, "target") : null;
  if (!Number.isFinite(input.hue) || input.hue < 0 || input.hue > 360) throw new Error(t("invalidColor"));
  return { name, icon, rule, target, hue: Math.round(input.hue) };
}

async function atomic<T>(callback: (tx: Prisma.TransactionClient) => Promise<T>) {
  try {
    return await prisma.$transaction(callback, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2034") {
      throw new Error((await errors())("conflict"));
    }
    throw error;
  }
}

async function findCofrinho(tx: Prisma.TransactionClient, id: string, userId: string) {
  const cofrinho = await tx.cofrinho.findFirst({ where: { id, userId, archivedAt: null } });
  if (!cofrinho) throw new Error((await errors())("notFound"));
  return cofrinho;
}

type BalanceRow = { id: string; balance: { toNumber(): number }; grossOffset: { toNumber(): number } };

async function changeBalance(tx: Prisma.TransactionClient, cofrinho: BalanceRow, delta: number) {
  const currentCents = Math.round(cofrinho.balance.toNumber() * 100);
  const cents = currentCents + Math.round(delta * 100);
  if (cents < 0) throw new Error((await errors())("negativeBalance"));
  if (cents > 99_999_999_999_999) throw new Error((await errors())("balanceLimit"));
  const offsetCents = Math.round(cofrinho.grossOffset.toNumber() * 100);
  const nextOffsetCents =
    cents === 0 ? 0 : delta < 0 && offsetCents > 0 ? Math.round((offsetCents * cents) / currentCents) : offsetCents;
  await tx.cofrinho.update({
    where: { id: cofrinho.id },
    data: {
      balance: { increment: delta },
      ...(nextOffsetCents !== offsetCents ? { grossOffset: nextOffsetCents / 100 } : {}),
    },
  });
}

export async function createCofrinho(input: CofrinhoInput) {
  const user = await requireUser();
  const data = await normalize(input);
  await prisma.cofrinho.create({ data: { userId: user.id, ...data } });
  revalidatePath("/", "layout");
}

export async function updateCofrinho(id: string, input: CofrinhoInput) {
  const user = await requireUser();
  const data = await normalize(input);
  await prisma.cofrinho.update({ where: { id, userId: user.id, archivedAt: null }, data });
  revalidatePath("/", "layout");
}

export async function archiveCofrinho(id: string) {
  const user = await requireUser();
  await atomic(async (tx) => {
    const cofrinho = await findCofrinho(tx, id, user.id);
    if (cofrinho.balance.toNumber() !== 0) throw new Error((await errors())("archiveBalance"));
    await tx.cofrinho.update({ where: { id }, data: { archivedAt: new Date() } });
  });
  revalidatePath("/", "layout");
}

async function transferCofrinho(
  id: string,
  amount: number,
  accountId: string,
  date: string | undefined,
  kind: "GUARDAR" | "RESGATAR",
) {
  const user = await requireUser();
  const t = await errors();
  const tTx = await getTranslations("cofrinhos.transactions");
  const value = await parseAmount(amount);
  const dateUtc = await parseDate(date);
  const delta = cofrinhoMovementDelta(kind, value);
  await atomic(async (tx) => {
    const cofrinho = await findCofrinho(tx, id, user.id);
    const account = await tx.bankAccount.findFirst({
      where: { id: accountId, userId: user.id, archivedAt: null },
      select: { id: true },
    });
    if (!account) throw new Error(t("accountNotFound"));
    if (kind === "RESGATAR" && value > cofrinho.balance.toNumber()) throw new Error(t("withdrawTooHigh"));
    await changeBalance(tx, cofrinho, delta);
    const txRecord = await tx.transaction.create({
      data: {
        userId: user.id,
        accountId: account.id,
        description: tTx(kind === "GUARDAR" ? "deposit" : "withdrawal", { name: cofrinho.name }),
        amount: -delta,
        date: dateUtc,
        kind: "MOVIMENTACAO",
      },
    });
    await tx.cofrinhoMovement.create({
      data: { cofrinhoId: id, transactionId: txRecord.id, amount: value, date: dateUtc, kind },
    });
    await tx.bankAccount.update({ where: { id: account.id }, data: { balance: { increment: -delta } } });
  });
  revalidatePath("/", "layout");
}

export async function guardarCofrinho(id: string, amount: number, accountId: string, date?: string) {
  await transferCofrinho(id, amount, accountId, date, "GUARDAR");
}

export async function resgatarCofrinho(id: string, amount: number, accountId: string, date?: string) {
  await transferCofrinho(id, amount, accountId, date, "RESGATAR");
}

export async function recordCofrinhoYield(id: string, amount: number, date: string) {
  const user = await requireUser();
  const value = await parseAmount(amount, "yield");
  const dateUtc = await parseDate(date);
  await atomic(async (tx) => {
    const cofrinho = await findCofrinho(tx, id, user.id);
    await changeBalance(tx, cofrinho, value);
    await tx.cofrinhoMovement.create({ data: { cofrinhoId: id, amount: value, date: dateUtc, kind: "RENDIMENTO" } });
  });
  revalidatePath("/", "layout");
}

export async function adjustCofrinhoBalance(
  id: string,
  newBalance: number,
  date: string,
  expectedBalance: number,
  grossBalance: number | null = null,
) {
  const user = await requireUser();
  const t = await errors();
  const value = await parseAmount(newBalance, "newBalance", 0, 999_999_999_999.99);
  const expected = await parseAmount(expectedBalance, "previousBalance", 0, 999_999_999_999.99);
  const gross = grossBalance === null ? null : await parseAmount(grossBalance, "grossBalance", 0, 999_999_999_999.99);
  if (gross !== null && gross < value) throw new Error(t("grossBelowNet"));
  const dateUtc = await parseDate(date);
  await atomic(async (tx) => {
    const cofrinho = await findCofrinho(tx, id, user.id);
    const balance = cofrinho.balance.toNumber();
    if (Math.round(balance * 100) !== Math.round(expected * 100)) throw new Error(t("balanceChanged"));
    const delta = (Math.round(value * 100) - Math.round(balance * 100)) / 100;
    const offsetCents = Math.round(cofrinho.grossOffset.toNumber() * 100);
    const nextOffsetCents =
      gross === null ? (value === 0 ? 0 : offsetCents) : Math.round(gross * 100) - Math.round(value * 100);
    if (delta === 0 && nextOffsetCents === offsetCents) throw new Error(t("sameBalance"));
    if (delta !== 0) {
      await changeBalance(tx, cofrinho, delta);
      await tx.cofrinhoMovement.create({ data: { cofrinhoId: id, amount: delta, date: dateUtc, kind: "AJUSTE" } });
    }
    if (nextOffsetCents !== offsetCents)
      await tx.cofrinho.update({ where: { id }, data: { grossOffset: nextOffsetCents / 100 } });
  });
  revalidatePath("/", "layout");
}

export async function updateCofrinhoMovement(id: string, amount: number, date: string) {
  const user = await requireUser();
  const t = await errors();
  const newValue = await parseAmount(amount);
  const newDate = await parseDate(date);
  await atomic(async (tx) => {
    const movement = await tx.cofrinhoMovement.findFirst({
      where: { id, cofrinho: { userId: user.id, archivedAt: null } },
    });
    if (!movement) throw new Error(t("movementNotFound"));
    if (movement.kind === "AJUSTE") throw new Error(t("adjustmentLocked"));
    const cofrinho = await findCofrinho(tx, movement.cofrinhoId, user.id);
    const diff = (Math.round(newValue * 100) - Math.round(movement.amount.toNumber() * 100)) / 100;
    const balanceDelta = cofrinhoMovementDelta(movement.kind, diff);
    await changeBalance(tx, cofrinho, balanceDelta);
    await tx.cofrinhoMovement.update({ where: { id }, data: { amount: newValue, date: newDate } });
    if (movement.transactionId) {
      const txRecord = await tx.transaction.findUnique({
        where: { id: movement.transactionId },
        select: { accountId: true },
      });
      if (!txRecord) throw new Error(t("linkedNotFound"));
      await tx.transaction.update({
        where: { id: movement.transactionId },
        data: { amount: { increment: -balanceDelta }, date: newDate },
      });
      await tx.bankAccount.update({
        where: { id: txRecord.accountId },
        data: { balance: { increment: -balanceDelta } },
      });
    }
  });
  revalidatePath("/", "layout");
}

export async function deleteCofrinhoMovement(id: string) {
  const user = await requireUser();
  const t = await errors();
  await atomic(async (tx) => {
    const movement = await tx.cofrinhoMovement.findFirst({
      where: { id, cofrinho: { userId: user.id, archivedAt: null } },
    });
    if (!movement) throw new Error(t("movementNotFound"));
    const cofrinho = await findCofrinho(tx, movement.cofrinhoId, user.id);
    await changeBalance(tx, cofrinho, -cofrinhoMovementDelta(movement.kind, movement.amount.toNumber()));
    await tx.cofrinhoMovement.delete({ where: { id } });
    if (movement.transactionId) {
      const txRecord = await tx.transaction.findUnique({
        where: { id: movement.transactionId },
        select: { accountId: true, amount: true },
      });
      if (!txRecord) throw new Error(t("linkedNotFound"));
      await tx.bankAccount.update({
        where: { id: txRecord.accountId },
        data: { balance: { decrement: txRecord.amount } },
      });
      await tx.transaction.delete({ where: { id: movement.transactionId } });
    }
  });
  revalidatePath("/", "layout");
}
