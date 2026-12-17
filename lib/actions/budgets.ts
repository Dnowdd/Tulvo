"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export interface BudgetInput {
  categoryId: string;
  limit: number;
}

async function validate(userId: string, input: BudgetInput) {
  const t = await getTranslations("budgets.errors");
  if (!Number.isFinite(input.limit) || input.limit < 0.01 || input.limit > 999_999_999) {
    throw new Error(t("invalidLimit"));
  }
  const category = await prisma.category.findFirst({
    where: { id: input.categoryId, userId, kind: "DESPESA" },
    select: { id: true },
  });
  if (!category) throw new Error(t("categoryNotFound"));
  return { categoryId: category.id, limit: Math.round(input.limit * 100) / 100 };
}

async function guardDuplicate(action: () => Promise<unknown>) {
  try {
    await action();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const t = await getTranslations("budgets.errors");
      throw new Error(t("duplicate"));
    }
    throw error;
  }
}

export async function createBudget(input: BudgetInput) {
  const user = await requireUser();
  const data = await validate(user.id, input);
  await guardDuplicate(() => prisma.budget.create({ data: { userId: user.id, ...data } }));
  revalidatePath("/", "layout");
}

export async function updateBudget(id: string, input: BudgetInput) {
  const user = await requireUser();
  const data = await validate(user.id, input);
  await guardDuplicate(() => prisma.budget.update({ where: { id, userId: user.id }, data }));
  revalidatePath("/", "layout");
}

export async function deleteBudget(id: string) {
  const user = await requireUser();
  await prisma.budget.delete({ where: { id, userId: user.id } });
  revalidatePath("/", "layout");
}
