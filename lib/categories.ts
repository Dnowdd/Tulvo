import { DEFAULT_CATEGORIES } from "@/lib/category-defaults";
import { prisma } from "@/lib/prisma";

export function seedDefaultCategories(userId: string) {
  return prisma.category.createMany({
    data: DEFAULT_CATEGORIES.map((category) => ({ ...category, userId })),
    skipDuplicates: true,
  });
}

export function getCategories(userId: string) {
  return prisma.category.findMany({
    where: { userId },
    orderBy: [{ kind: "asc" }, { name: "asc" }],
  });
}
