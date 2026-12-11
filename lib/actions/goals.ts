"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export interface GoalInput {
  name: string;
  target: number;
  monthly: number;
  current: number;
  cofrinhoIds: string[];
}

async function linkCofrinhos(tx: Prisma.TransactionClient, userId: string, goalId: string, cofrinhoIds: string[]) {
  const t = await getTranslations("goals.errors");
  const ids = [...new Set(cofrinhoIds)];
  const found = await tx.cofrinho.findMany({
    where: { id: { in: ids }, userId, archivedAt: null },
    select: { id: true, name: true, goalId: true },
  });
  if (found.length !== ids.length) throw new Error(t("cofrinhoNotFound"));
  const taken = found.find((cofrinho) => cofrinho.goalId && cofrinho.goalId !== goalId);
  if (taken) throw new Error(t("cofrinhoTaken", { name: taken.name }));
  await tx.cofrinho.updateMany({ where: { goalId, userId, id: { notIn: ids } }, data: { goalId: null } });
  if (ids.length) await tx.cofrinho.updateMany({ where: { id: { in: ids }, userId }, data: { goalId } });
}

type AmountLabel = "target" | "monthly" | "initial" | "deposit" | "withdrawal";

async function parseAmount(value: number, label: AmountLabel, min = 0) {
  if (!Number.isFinite(value) || value < min || value > 999_999_999) {
    const t = await getTranslations("goals.errors");
    throw new Error(t("invalidAmount", { label: t(`labels.${label}`) }));
  }
  return Math.round(value * 100) / 100;
}

export async function createGoal(input: GoalInput) {
  const user = await requireUser();
  const t = await getTranslations("goals.errors");
  const name = input.name.trim();
  if (!name || name.length > 60) throw new Error(t("invalidName"));
  const target = await parseAmount(input.target, "target", 0.01);
  const monthly = await parseAmount(input.monthly, "monthly");
  const current = input.cofrinhoIds.length ? 0 : await parseAmount(input.current, "initial");

  await prisma.$transaction(async (tx) => {
    const goal = await tx.goal.create({ data: { userId: user.id, name, target, monthly, current } });
    await linkCofrinhos(tx, user.id, goal.id, input.cofrinhoIds);
  });
  revalidatePath("/", "layout");
}

export async function updateGoal(id: string, input: Omit<GoalInput, "current">) {
  const user = await requireUser();
  const t = await getTranslations("goals.errors");
  const name = input.name.trim();
  if (!name || name.length > 60) throw new Error(t("invalidName"));
  const target = await parseAmount(input.target, "target", 0.01);
  const monthly = await parseAmount(input.monthly, "monthly");

  await prisma.$transaction(async (tx) => {
    await tx.goal.update({ where: { id, userId: user.id }, data: { name, target, monthly } });
    await linkCofrinhos(tx, user.id, id, input.cofrinhoIds);
  });
  revalidatePath("/", "layout");
}

export async function depositGoal(id: string, amount: number) {
  const user = await requireUser();
  const t = await getTranslations("goals.errors");
  const value = await parseAmount(amount, "deposit", 0.01);
  const goal = await prisma.goal.findFirst({
    where: { id, userId: user.id },
    select: { _count: { select: { cofrinhos: true } } },
  });
  if (!goal) throw new Error(t("goalNotFound"));
  if (goal._count.cofrinhos) throw new Error(t("managedByCofrinhos"));
  await prisma.goal.update({ where: { id }, data: { current: { increment: value } } });
  revalidatePath("/", "layout");
}

export async function withdrawGoal(id: string, amount: number) {
  const user = await requireUser();
  const t = await getTranslations("goals.errors");
  const value = await parseAmount(amount, "withdrawal", 0.01);
  await prisma.$transaction(async (tx) => {
    const goal = await tx.goal.findFirst({
      where: { id, userId: user.id },
      select: { current: true, _count: { select: { cofrinhos: true } } },
    });
    if (!goal) throw new Error(t("goalNotFound"));
    if (goal._count.cofrinhos) throw new Error(t("managedByCofrinhos"));
    if (value > goal.current.toNumber()) throw new Error(t("withdrawTooHigh"));
    await tx.goal.update({ where: { id }, data: { current: { decrement: value } } });
  });
  revalidatePath("/", "layout");
}

export async function deleteGoal(id: string) {
  const user = await requireUser();
  await prisma.goal.delete({ where: { id, userId: user.id } });
  revalidatePath("/", "layout");
}
