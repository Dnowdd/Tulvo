"use server";

import { revalidatePath } from "next/cache";
import { BankAccountType } from "@/lib/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export interface BankAccountInput {
  name: string;
  bank: string;
  type: BankAccountType;
  last4: string;
  hue: number;
  balance: number;
}

function parseInput(input: BankAccountInput) {
  const name = input.name.trim();
  if (!name || name.length > 40) throw new Error("O nome deve ter entre 1 e 40 caracteres.");
  const bank = input.bank.trim();
  if (!bank || bank.length > 40) throw new Error("A instituição deve ter entre 1 e 40 caracteres.");
  if (!Object.values(BankAccountType).includes(input.type)) throw new Error("Tipo de conta inválido.");
  const last4 = input.last4.trim();
  if (last4 && !/^\d{4}$/.test(last4)) throw new Error("Os últimos dígitos devem ser 4 números.");
  const hue = Math.round(input.hue);
  if (hue < 0 || hue > 360) throw new Error("Cor inválida.");
  if (!Number.isFinite(input.balance) || Math.abs(input.balance) > 999_999_999) throw new Error("Saldo inválido.");
  const balance = Math.round(input.balance * 100) / 100;
  return { name, bank, type: input.type, last4: last4 || null, hue, balance };
}

export async function createBankAccount(input: BankAccountInput) {
  const user = await requireUser();
  const data = parseInput(input);
  await prisma.bankAccount.create({ data: { ...data, userId: user.id } });
  revalidatePath("/", "layout");
}

export async function updateBankAccount(id: string, input: BankAccountInput) {
  const user = await requireUser();
  const data = parseInput(input);
  await prisma.bankAccount.update({ where: { id, userId: user.id }, data });
  revalidatePath("/", "layout");
}

export async function archiveBankAccount(id: string) {
  const user = await requireUser();
  await prisma.bankAccount.update({
    where: { id, userId: user.id },
    data: { archivedAt: new Date() },
  });
  revalidatePath("/", "layout");
}
