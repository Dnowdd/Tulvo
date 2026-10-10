"use server";

import { revalidatePath } from "next/cache";
import { todayUtc } from "@/lib/dates";
import { AssetClass } from "@/lib/generated/prisma/enums";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export interface HoldingInput {
  name: string;
  assetClass: AssetClass;
  invested: number;
  currentValue: number;
}

function parseAmount(value: number, label = "Valor") {
  if (!Number.isFinite(value) || value <= 0 || value > 999_999_999) throw new Error(`${label} inválido.`);
  return Math.round(value * 100) / 100;
}

async function recordValuation(tx: Prisma.TransactionClient, holdingId: string, value: number) {
  const date = todayUtc();
  await tx.holdingValuation.upsert({
    where: { holdingId_date: { holdingId, date } },
    create: { holdingId, date, value },
    update: { value },
  });
}

export async function createHolding(input: HoldingInput) {
  const user = await requireUser();
  const name = input.name.trim();
  if (!name || name.length > 60) throw new Error("O nome deve ter entre 1 e 60 caracteres.");
  if (!Object.values(AssetClass).includes(input.assetClass)) throw new Error("Classe inválida.");
  const invested = parseAmount(input.invested, "Valor aplicado");
  const currentValue = parseAmount(input.currentValue, "Valor atual");

  await prisma.$transaction(async (tx) => {
    const holding = await tx.holding.create({
      data: { userId: user.id, name, assetClass: input.assetClass, invested, currentValue },
    });
    await recordValuation(tx, holding.id, currentValue);
  });

  revalidatePath("/", "layout");
}

export async function updateHolding(id: string, name: string, assetClass: AssetClass) {
  const user = await requireUser();
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 60) throw new Error("O nome deve ter entre 1 e 60 caracteres.");
  if (!Object.values(AssetClass).includes(assetClass)) throw new Error("Classe inválida.");
  await prisma.holding.update({ where: { id, userId: user.id }, data: { name: trimmed, assetClass } });
  revalidatePath("/", "layout");
}

export async function updateHoldingValue(id: string, currentValue: number) {
  const user = await requireUser();
  const value = parseAmount(currentValue, "Valor atual");
  await prisma.$transaction(async (tx) => {
    const holding = await tx.holding.findFirst({
      where: { id, userId: user.id, archivedAt: null },
      select: { id: true },
    });
    if (!holding) throw new Error("Ativo não encontrado.");
    await tx.holding.update({ where: { id: holding.id }, data: { currentValue: value } });
    await recordValuation(tx, holding.id, value);
  });
  revalidatePath("/", "layout");
}

export async function contributeHolding(id: string, amount: number, accountId: string | null) {
  const user = await requireUser();
  const value = parseAmount(amount, "Aporte");

  await prisma.$transaction(async (tx) => {
    const holding = await tx.holding.findFirst({ where: { id, userId: user.id, archivedAt: null } });
    if (!holding) throw new Error("Ativo não encontrado.");

    const newValue = holding.currentValue.toNumber() + value;
    await tx.holding.update({
      where: { id: holding.id },
      data: { invested: { increment: value }, currentValue: newValue },
    });
    await recordValuation(tx, holding.id, newValue);

    if (accountId) {
      const account = await tx.bankAccount.findFirst({
        where: { id: accountId, userId: user.id, archivedAt: null },
        select: { id: true },
      });
      if (!account) throw new Error("Conta não encontrada.");
      await tx.transaction.create({
        data: {
          userId: user.id,
          accountId: account.id,
          description: `Aporte: ${holding.name}`,
          amount: -value,
          date: todayUtc(),
          kind: "MOVIMENTACAO",
        },
      });
      await tx.bankAccount.update({ where: { id: account.id }, data: { balance: { decrement: value } } });
    }
  });

  revalidatePath("/", "layout");
}

export async function redeemHolding(id: string, amount: number, accountId: string | null) {
  const user = await requireUser();
  const value = parseAmount(amount, "Resgate");

  await prisma.$transaction(async (tx) => {
    const holding = await tx.holding.findFirst({ where: { id, userId: user.id, archivedAt: null } });
    if (!holding) throw new Error("Ativo não encontrado.");

    const current = holding.currentValue.toNumber();
    if (value > current) throw new Error("Resgate maior que o valor atual do ativo.");

    const fraction = current > 0 ? value / current : 0;
    const newValue = current - value;
    const newInvested = Math.round(holding.invested.toNumber() * (1 - fraction) * 100) / 100;
    await tx.holding.update({ where: { id: holding.id }, data: { currentValue: newValue, invested: newInvested } });
    await recordValuation(tx, holding.id, newValue);

    if (accountId) {
      const account = await tx.bankAccount.findFirst({
        where: { id: accountId, userId: user.id, archivedAt: null },
        select: { id: true },
      });
      if (!account) throw new Error("Conta não encontrada.");
      await tx.transaction.create({
        data: {
          userId: user.id,
          accountId: account.id,
          description: `Resgate: ${holding.name}`,
          amount: value,
          date: todayUtc(),
          kind: "MOVIMENTACAO",
        },
      });
      await tx.bankAccount.update({ where: { id: account.id }, data: { balance: { increment: value } } });
    }
  });

  revalidatePath("/", "layout");
}

export async function archiveHolding(id: string) {
  const user = await requireUser();
  await prisma.holding.update({ where: { id, userId: user.id }, data: { archivedAt: new Date() } });
  revalidatePath("/", "layout");
}
