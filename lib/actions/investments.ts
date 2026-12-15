"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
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

type AmountLabel = "value" | "invested" | "currentValue" | "contribution" | "redemption";

async function parseAmount(value: number, label: AmountLabel = "value") {
  if (!Number.isFinite(value) || value <= 0 || value > 999_999_999) {
    const t = await getTranslations("investments.errors");
    throw new Error(t("invalidAmount", { label: t(`labels.${label}`) }));
  }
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
  const t = await getTranslations("investments.errors");
  const name = input.name.trim();
  if (!name || name.length > 60) throw new Error(t("invalidName"));
  if (!Object.values(AssetClass).includes(input.assetClass)) throw new Error(t("invalidClass"));
  const invested = await parseAmount(input.invested, "invested");
  const currentValue = await parseAmount(input.currentValue, "currentValue");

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
  const t = await getTranslations("investments.errors");
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 60) throw new Error(t("invalidName"));
  if (!Object.values(AssetClass).includes(assetClass)) throw new Error(t("invalidClass"));
  await prisma.holding.update({ where: { id, userId: user.id }, data: { name: trimmed, assetClass } });
  revalidatePath("/", "layout");
}

export async function updateHoldingValue(id: string, currentValue: number) {
  const user = await requireUser();
  const t = await getTranslations("investments.errors");
  const value = await parseAmount(currentValue, "currentValue");
  await prisma.$transaction(async (tx) => {
    const holding = await tx.holding.findFirst({
      where: { id, userId: user.id, archivedAt: null },
      select: { id: true },
    });
    if (!holding) throw new Error(t("holdingNotFound"));
    await tx.holding.update({ where: { id: holding.id }, data: { currentValue: value } });
    await recordValuation(tx, holding.id, value);
  });
  revalidatePath("/", "layout");
}

export async function contributeHolding(id: string, amount: number, accountId: string | null) {
  const user = await requireUser();
  const t = await getTranslations("investments.errors");
  const tTx = await getTranslations("investments.transactions");
  const value = await parseAmount(amount, "contribution");

  await prisma.$transaction(async (tx) => {
    const holding = await tx.holding.findFirst({ where: { id, userId: user.id, archivedAt: null } });
    if (!holding) throw new Error(t("holdingNotFound"));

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
      if (!account) throw new Error(t("accountNotFound"));
      await tx.transaction.create({
        data: {
          userId: user.id,
          accountId: account.id,
          description: tTx("contribution", { name: holding.name }),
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
  const t = await getTranslations("investments.errors");
  const tTx = await getTranslations("investments.transactions");
  const value = await parseAmount(amount, "redemption");

  await prisma.$transaction(async (tx) => {
    const holding = await tx.holding.findFirst({ where: { id, userId: user.id, archivedAt: null } });
    if (!holding) throw new Error(t("holdingNotFound"));

    const current = holding.currentValue.toNumber();
    if (value > current) throw new Error(t("redeemTooHigh"));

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
      if (!account) throw new Error(t("accountNotFound"));
      await tx.transaction.create({
        data: {
          userId: user.id,
          accountId: account.id,
          description: tTx("redemption", { name: holding.name }),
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
  await prisma.$transaction(
    [
      prisma.holding.update({ where: { id, userId: user.id }, data: { archivedAt: new Date() } }),
      prisma.pluggyInvestmentLink.deleteMany({ where: { holdingId: id, userId: user.id } }),
    ],
    { isolationLevel: "Serializable" },
  );
  revalidatePath("/", "layout");
}
