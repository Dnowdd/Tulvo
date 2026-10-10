"use server";

import { revalidatePath } from "next/cache";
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

function parseAmount(value: number, label = "Valor", min = 0.01, max = 999_999_999) {
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(`${label} inválido.`);
  return Math.round(value * 100) / 100;
}

function parseDate(value?: string) {
  if (value === undefined) return todayUtc();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Data inválida.");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error("Data inválida.");
  return date;
}

function normalize(input: CofrinhoInput) {
  const name = input.name.trim();
  if (!name || name.length > 60) throw new Error("O nome deve ter entre 1 e 60 caracteres.");
  const icon = COFRINHO_ICONS.includes(input.icon) ? input.icon : "coin";
  const rule = input.rule.trim().slice(0, 60) || null;
  const target = input.target != null ? parseAmount(input.target, "Meta") : null;
  if (!Number.isFinite(input.hue) || input.hue < 0 || input.hue > 360) throw new Error("Cor inválida.");
  return { name, icon, rule, target, hue: Math.round(input.hue) };
}

async function atomic<T>(callback: (tx: Prisma.TransactionClient) => Promise<T>) {
  try {
    return await prisma.$transaction(callback, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2034") {
      throw new Error("O saldo foi alterado por outra operação. Atualize a página e tente novamente.");
    }
    throw error;
  }
}

async function findCofrinho(tx: Prisma.TransactionClient, id: string, userId: string) {
  const cofrinho = await tx.cofrinho.findFirst({ where: { id, userId, archivedAt: null } });
  if (!cofrinho) throw new Error("Cofrinho não encontrado.");
  return cofrinho;
}

type BalanceRow = { id: string; balance: { toNumber(): number }; grossOffset: { toNumber(): number } };

async function changeBalance(tx: Prisma.TransactionClient, cofrinho: BalanceRow, delta: number) {
  const currentCents = Math.round(cofrinho.balance.toNumber() * 100);
  const cents = currentCents + Math.round(delta * 100);
  if (cents < 0)
    throw new Error("Esta operação deixaria o cofrinho com saldo negativo. Revise as movimentações posteriores.");
  if (cents > 99_999_999_999_999) throw new Error("Saldo acima do limite permitido.");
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
  const data = normalize(input);
  await prisma.cofrinho.create({ data: { userId: user.id, ...data } });
  revalidatePath("/", "layout");
}

export async function updateCofrinho(id: string, input: CofrinhoInput) {
  const user = await requireUser();
  const data = normalize(input);
  await prisma.cofrinho.update({ where: { id, userId: user.id, archivedAt: null }, data });
  revalidatePath("/", "layout");
}

export async function archiveCofrinho(id: string) {
  const user = await requireUser();
  await atomic(async (tx) => {
    const cofrinho = await findCofrinho(tx, id, user.id);
    if (cofrinho.balance.toNumber() !== 0) throw new Error("Resgate todo o saldo antes de arquivar o cofrinho.");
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
  const value = parseAmount(amount);
  const dateUtc = parseDate(date);
  const delta = cofrinhoMovementDelta(kind, value);
  await atomic(async (tx) => {
    const cofrinho = await findCofrinho(tx, id, user.id);
    const account = await tx.bankAccount.findFirst({
      where: { id: accountId, userId: user.id, archivedAt: null },
      select: { id: true },
    });
    if (!account) throw new Error("Conta não encontrada.");
    if (kind === "RESGATAR" && value > cofrinho.balance.toNumber())
      throw new Error("Resgate maior que o saldo do cofrinho.");
    await changeBalance(tx, cofrinho, delta);
    const txRecord = await tx.transaction.create({
      data: {
        userId: user.id,
        accountId: account.id,
        description: `${kind === "GUARDAR" ? "Guardado" : "Resgate"}: ${cofrinho.name}`,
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
  const value = parseAmount(amount, "Rendimento");
  const dateUtc = parseDate(date);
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
  const value = parseAmount(newBalance, "Novo saldo", 0, 999_999_999_999.99);
  const expected = parseAmount(expectedBalance, "Saldo anterior", 0, 999_999_999_999.99);
  const gross = grossBalance === null ? null : parseAmount(grossBalance, "Saldo bruto", 0, 999_999_999_999.99);
  if (gross !== null && gross < value) throw new Error("O saldo bruto não pode ser menor que o líquido.");
  const dateUtc = parseDate(date);
  await atomic(async (tx) => {
    const cofrinho = await findCofrinho(tx, id, user.id);
    const balance = cofrinho.balance.toNumber();
    if (Math.round(balance * 100) !== Math.round(expected * 100))
      throw new Error("O saldo mudou desde que você abriu o formulário. Atualize a página antes de ajustar.");
    const delta = (Math.round(value * 100) - Math.round(balance * 100)) / 100;
    const offsetCents = Math.round(cofrinho.grossOffset.toNumber() * 100);
    const nextOffsetCents =
      gross === null ? (value === 0 ? 0 : offsetCents) : Math.round(gross * 100) - Math.round(value * 100);
    if (delta === 0 && nextOffsetCents === offsetCents) throw new Error("Informe um saldo diferente do atual.");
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
  const newValue = parseAmount(amount);
  const newDate = parseDate(date);
  await atomic(async (tx) => {
    const movement = await tx.cofrinhoMovement.findFirst({
      where: { id, cofrinho: { userId: user.id, archivedAt: null } },
    });
    if (!movement) throw new Error("Movimento não encontrado.");
    if (movement.kind === "AJUSTE")
      throw new Error("Registre um novo ajuste para corrigir o saldo, ou exclua este pelo extrato.");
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
      if (!txRecord) throw new Error("Lançamento vinculado não encontrado.");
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
  await atomic(async (tx) => {
    const movement = await tx.cofrinhoMovement.findFirst({
      where: { id, cofrinho: { userId: user.id, archivedAt: null } },
    });
    if (!movement) throw new Error("Movimento não encontrado.");
    const cofrinho = await findCofrinho(tx, movement.cofrinhoId, user.id);
    await changeBalance(tx, cofrinho, -cofrinhoMovementDelta(movement.kind, movement.amount.toNumber()));
    await tx.cofrinhoMovement.delete({ where: { id } });
    if (movement.transactionId) {
      const txRecord = await tx.transaction.findUnique({
        where: { id: movement.transactionId },
        select: { accountId: true, amount: true },
      });
      if (!txRecord) throw new Error("Lançamento vinculado não encontrado.");
      await tx.bankAccount.update({
        where: { id: txRecord.accountId },
        data: { balance: { decrement: txRecord.amount } },
      });
      await tx.transaction.delete({ where: { id: movement.transactionId } });
    }
  });
  revalidatePath("/", "layout");
}
