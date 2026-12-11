"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { CategoryKind } from "@/lib/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export interface CategoryInput {
  name: string;
  kind: CategoryKind;
  hue: number;
}

async function parseInput(input: CategoryInput): Promise<CategoryInput> {
  const t = await getTranslations("categories.errors");
  const name = input.name.trim();
  if (!name || name.length > 40) throw new Error(t("nameLength"));
  if (!Object.values(CategoryKind).includes(input.kind)) throw new Error(t("invalidKind"));
  const hue = Math.round(input.hue);
  if (hue < 0 || hue > 360) throw new Error(t("invalidColor"));
  return { name, kind: input.kind, hue };
}

export async function createCategory(input: CategoryInput) {
  const user = await requireUser();
  const data = await parseInput(input);
  const category = await prisma.category.create({ data: { ...data, userId: user.id } });
  revalidatePath("/", "layout");
  return category;
}

export async function updateCategory(id: string, input: CategoryInput) {
  const user = await requireUser();
  const data = await parseInput(input);
  const category = await prisma.category.update({ where: { id, userId: user.id }, data });
  revalidatePath("/", "layout");
  return category;
}

export async function deleteCategory(id: string) {
  const user = await requireUser();
  await prisma.category.delete({ where: { id, userId: user.id } });
  revalidatePath("/", "layout");
}
