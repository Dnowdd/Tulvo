"use server";

import { revalidatePath } from "next/cache";
import type { BoxIconName } from "@/components/ui/BoxIcon";
import { COFRINHO_ICONS } from "@/lib/cofrinho-types";
import { todayUtc } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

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
    await tx.cofrinhoMovement.create({ data: { cofrinhoId: cofrinho.id, amount: value, date: dateUtc, kind: "GUARDAR" } });
    await tx.transaction.create({
      data: { userId: user.id, accountId: account.id, description: `Guardado: ${cofrinho.name}`, amount: -value, date: dateUtc, kind: "MOVIMENTACAO" },
    });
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
    await tx.cofrinhoMovement.create({ data: { cofrinhoId: cofrinho.id, amount: value, date: dateUtc, kind: "RESGATAR" } });
    await tx.transaction.create({
      data: { userId: user.id, accountId: account.id, description: `Resgate: ${cofrinho.name}`, amount: value, date: dateUtc, kind: "MOVIMENTACAO" },
    });
    await tx.bankAccount.update({ where: { id: account.id }, data: { balance: { increment: value } } });
  });

  revalidatePath("/", "layout");
}
