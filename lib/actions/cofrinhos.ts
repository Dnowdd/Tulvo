"use server";

import { revalidatePath } from "next/cache";
import type { BoxIconName } from "@/components/ui/BoxIcon";
import { COFRINHO_ICONS } from "@/lib/cofrinho-types";
import { getCofrinhoMovements } from "@/lib/cofrinhos";
import { todayUtc } from "@/lib/dates";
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

function parseAmount(value: number, label = "Valor", min = 0.01) {
  if (!Number.isFinite(value) || value < min || value > 999_999_999) throw new Error(`${label} inválido.`);
  return Math.round(value * 100) / 100;
}

function normalize(input: CofrinhoInput) {
  const name = input.name.trim();
  if (!name || name.length > 60) throw new Error("O nome deve ter entre 1 e 60 caracteres.");
  const icon = COFRINHO_ICONS.includes(input.icon) ? input.icon : "coin";
  const rule = input.rule.trim().slice(0, 60) || null;
  const target = input.target != null ? parseAmount(input.target, "Meta") : null;
  return { name, icon, rule, target, hue: input.hue };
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
  await prisma.cofrinho.update({ where: { id, userId: user.id }, data });
  revalidatePath("/", "layout");
}

export async function archiveCofrinho(id: string) {
  const user = await requireUser();
  const cofrinho = await prisma.cofrinho.findFirst({ where: { id, userId: user.id, archivedAt: null }, select: { balance: true } });
  if (!cofrinho) throw new Error("Cofrinho não encontrado.");
  if (cofrinho.balance.toNumber() > 0) throw new Error("Resgate todo o saldo antes de arquivar o cofrinho.");
  await prisma.cofrinho.update({ where: { id }, data: { archivedAt: new Date() } });
  revalidatePath("/", "layout");
}

export async function guardarCofrinho(id: string, amount: number, accountId: string, date?: string) {
  const user = await requireUser();
  const value = parseAmount(amount, "Valor");
  const dateUtc = date ? new Date(date) : todayUtc();

  await prisma.$transaction(async (tx) => {
    const cofrinho = await tx.cofrinho.findFirst({ where: { id, userId: user.id, archivedAt: null } });
    if (!cofrinho) throw new Error("Cofrinho não encontrado.");
    const account = await tx.bankAccount.findFirst({ where: { id: accountId, userId: user.id, archivedAt: null }, select: { id: true } });
    if (!account) throw new Error("Conta não encontrada.");

    await tx.cofrinho.update({ where: { id: cofrinho.id }, data: { balance: { increment: value } } });
    const txRecord = await tx.transaction.create({
      data: { userId: user.id, accountId: account.id, description: `Guardado: ${cofrinho.name}`, amount: -value, date: dateUtc, kind: "MOVIMENTACAO" },
    });
    await tx.cofrinhoMovement.create({ data: { cofrinhoId: cofrinho.id, transactionId: txRecord.id, amount: value, date: dateUtc, kind: "GUARDAR" } });
    await tx.bankAccount.update({ where: { id: account.id }, data: { balance: { decrement: value } } });
  });

  revalidatePath("/", "layout");
}

export async function resgatarCofrinho(id: string, amount: number, accountId: string, date?: string) {
  const user = await requireUser();
  const value = parseAmount(amount, "Valor");
  const dateUtc = date ? new Date(date) : todayUtc();

  await prisma.$transaction(async (tx) => {
    const cofrinho = await tx.cofrinho.findFirst({ where: { id, userId: user.id, archivedAt: null } });
    if (!cofrinho) throw new Error("Cofrinho não encontrado.");
    if (value > cofrinho.balance.toNumber()) throw new Error("Resgate maior que o saldo do cofrinho.");
    const account = await tx.bankAccount.findFirst({ where: { id: accountId, userId: user.id, archivedAt: null }, select: { id: true } });
    if (!account) throw new Error("Conta não encontrada.");

    await tx.cofrinho.update({ where: { id: cofrinho.id }, data: { balance: { decrement: value } } });
    const txRecord = await tx.transaction.create({
      data: { userId: user.id, accountId: account.id, description: `Resgate: ${cofrinho.name}`, amount: value, date: dateUtc, kind: "MOVIMENTACAO" },
    });
    await tx.cofrinhoMovement.create({ data: { cofrinhoId: cofrinho.id, transactionId: txRecord.id, amount: value, date: dateUtc, kind: "RESGATAR" } });
    await tx.bankAccount.update({ where: { id: account.id }, data: { balance: { increment: value } } });
  });

  revalidatePath("/", "layout");
}

export async function updateCofrinhoMovement(id: string, amount: number, date: string) {
  const user = await requireUser();
  const newValue = parseAmount(amount, "Valor");
  const newDate = new Date(date);

  await prisma.$transaction(async (tx) => {
    const movement = await tx.cofrinhoMovement.findFirst({
      where: { id, cofrinho: { userId: user.id } },
    });
    if (!movement) throw new Error("Movimento não encontrado.");

    const oldValue = movement.amount.toNumber();
    const diff = newValue - oldValue;
    const balanceDelta = movement.kind === "GUARDAR" ? diff : -diff;

    await tx.cofrinho.update({ where: { id: movement.cofrinhoId }, data: { balance: { increment: balanceDelta } } });
    await tx.cofrinhoMovement.update({ where: { id }, data: { amount: newValue, date: newDate } });

    if (movement.transactionId) {
      const txRecord = await tx.transaction.findUnique({ where: { id: movement.transactionId }, select: { accountId: true } });
      if (txRecord) {
        const txDiff = movement.kind === "GUARDAR" ? -diff : diff;
        await tx.transaction.update({ where: { id: movement.transactionId }, data: { amount: { increment: txDiff }, date: newDate } });
        await tx.bankAccount.update({ where: { id: txRecord.accountId }, data: { balance: { decrement: txDiff } } });
      }
    }
  });

  revalidatePath("/", "layout");
}

export async function deleteCofrinhoMovement(id: string) {
  const user = await requireUser();

  await prisma.$transaction(async (tx) => {
    const movement = await tx.cofrinhoMovement.findFirst({
      where: { id, cofrinho: { userId: user.id } },
    });
    if (!movement) throw new Error("Movimento não encontrado.");

    const value = movement.amount.toNumber();
    const balanceDelta = movement.kind === "GUARDAR" ? -value : value;
    await tx.cofrinho.update({ where: { id: movement.cofrinhoId }, data: { balance: { increment: balanceDelta } } });

    if (movement.transactionId) {
      const txRecord = await tx.transaction.findUnique({ where: { id: movement.transactionId }, select: { accountId: true, amount: true } });
      if (txRecord) {
        await tx.bankAccount.update({ where: { id: txRecord.accountId }, data: { balance: { decrement: txRecord.amount } } });
        await tx.transaction.delete({ where: { id: movement.transactionId } });
      }
    }

    await tx.cofrinhoMovement.delete({ where: { id } });
  });

  revalidatePath("/", "layout");
}
