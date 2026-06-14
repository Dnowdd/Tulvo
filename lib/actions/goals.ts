"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export interface GoalInput {
  name: string;
  target: number;
  monthly: number;
  current: number;
  cofrinhoId: string | null;
}

async function resolveCofrinho(userId: string, cofrinhoId: string | null, goalId?: string) {
  if (!cofrinhoId) return null;
  const cofrinho = await prisma.cofrinho.findFirst({ where: { id: cofrinhoId, userId, archivedAt: null }, select: { id: true, goal: { select: { id: true } } } });
  if (!cofrinho) throw new Error("Cofrinho não encontrado.");
  if (cofrinho.goal && cofrinho.goal.id !== goalId) throw new Error("Este cofrinho já está vinculado a outra meta.");
  return cofrinho.id;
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
  const cofrinhoId = await resolveCofrinho(user.id, input.cofrinhoId);
  const current = cofrinhoId ? 0 : parseAmount(input.current, "Valor inicial");

  await prisma.goal.create({ data: { userId: user.id, name, target, monthly, current, cofrinhoId } });
  revalidatePath("/", "layout");
}

export async function updateGoal(id: string, input: Omit<GoalInput, "current">) {
  const user = await requireUser();
  const name = input.name.trim();
  if (!name || name.length > 60) throw new Error("O nome deve ter entre 1 e 60 caracteres.");
  const target = parseAmount(input.target, "Objetivo", 0.01);
  const monthly = parseAmount(input.monthly, "Aporte mensal");
  const cofrinhoId = await resolveCofrinho(user.id, input.cofrinhoId, id);

  await prisma.goal.update({ where: { id, userId: user.id }, data: { name, target, monthly, cofrinhoId } });
  revalidatePath("/", "layout");
}

export async function depositGoal(id: string, amount: number) {
  const user = await requireUser();
  const value = parseAmount(amount, "Aporte", 0.01);
  const goal = await prisma.goal.findFirst({ where: { id, userId: user.id }, select: { cofrinhoId: true } });
  if (!goal) throw new Error("Meta não encontrada.");
  if (goal.cofrinhoId) throw new Error("Esta meta é gerida pelo cofrinho vinculado.");
  await prisma.goal.update({ where: { id }, data: { current: { increment: value } } });
  revalidatePath("/", "layout");
}

export async function withdrawGoal(id: string, amount: number) {
  const user = await requireUser();
  const value = parseAmount(amount, "Resgate", 0.01);
  await prisma.$transaction(async (tx) => {
    const goal = await tx.goal.findFirst({ where: { id, userId: user.id }, select: { current: true, cofrinhoId: true } });
    if (!goal) throw new Error("Meta não encontrada.");
    if (goal.cofrinhoId) throw new Error("Esta meta é gerida pelo cofrinho vinculado.");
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
