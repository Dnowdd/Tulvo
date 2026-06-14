"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export interface GoalInput {
  name: string;
  target: number;
  monthly: number;
  current: number;
}

function parseAmount(value: number, label = "Valor", min = 0) {
  if (!Number.isFinite(value) || value < min || value > 999_999_999) throw new Error(`${label} inválido.`);
  return Math.round(value * 100) / 100;
}

export async function createGoal(input: GoalInput) {
  const user = await requireUser();
  const name = input.name.trim();
  if (!name || name.length > 60) throw new Error("O nome deve ter entre 1 e 60 caracteres.");
  const target = parseAmount(input.target, "Objetivo", 0.01);
  const monthly = parseAmount(input.monthly, "Aporte mensal");
  const current = parseAmount(input.current, "Valor inicial");

  await prisma.goal.create({ data: { userId: user.id, name, target, monthly, current } });
  revalidatePath("/", "layout");
}

export async function updateGoal(id: string, input: Omit<GoalInput, "current">) {
  const user = await requireUser();
  const name = input.name.trim();
  if (!name || name.length > 60) throw new Error("O nome deve ter entre 1 e 60 caracteres.");
  const target = parseAmount(input.target, "Objetivo", 0.01);
  const monthly = parseAmount(input.monthly, "Aporte mensal");

  await prisma.goal.update({ where: { id, userId: user.id }, data: { name, target, monthly } });
  revalidatePath("/", "layout");
}

export async function depositGoal(id: string, amount: number) {
  const user = await requireUser();
  const value = parseAmount(amount, "Aporte", 0.01);
  await prisma.goal.update({ where: { id, userId: user.id }, data: { current: { increment: value } } });
  revalidatePath("/", "layout");
}

export async function withdrawGoal(id: string, amount: number) {
  const user = await requireUser();
  const value = parseAmount(amount, "Resgate", 0.01);
  await prisma.$transaction(async (tx) => {
    const goal = await tx.goal.findFirst({ where: { id, userId: user.id }, select: { current: true } });
    if (!goal) throw new Error("Meta não encontrada.");
    if (value > goal.current.toNumber()) throw new Error("Resgate maior que o valor guardado.");
    await tx.goal.update({ where: { id }, data: { current: { decrement: value } } });
  });
  revalidatePath("/", "layout");
}

export async function deleteGoal(id: string) {
  const user = await requireUser();
  await prisma.goal.delete({ where: { id, userId: user.id } });
  revalidatePath("/", "layout");
}
