import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { TAGS_PER_ENTRY_MAX, uniqueTagIds, type TagRef } from "@/lib/tag-math";

export interface TagOption extends TagRef {
  uses: number;
}

export const tagSelect = { id: true, name: true, hue: true } satisfies Prisma.TagSelect;

export function sortTags<T extends { name: string }>(tags: readonly T[]) {
  return [...tags].sort((a, b) => a.name.localeCompare(b.name));
}

export async function getTags(userId: string): Promise<TagOption[]> {
  const rows = await prisma.tag.findMany({
    where: { userId },
    orderBy: { name: "asc" },
    select: { ...tagSelect, _count: { select: { transactions: true, cardExpenses: true } } },
  });
  return rows.map(({ _count, ...tag }) => ({ ...tag, uses: _count.transactions + _count.cardExpenses }));
}

export async function ownedTagIds(
  db: Pick<Prisma.TransactionClient, "tag">,
  userId: string,
  ids: readonly unknown[] | undefined,
  tooMany: string,
  notFound: string,
) {
  const unique = uniqueTagIds(ids ?? []);
  if (unique.length > TAGS_PER_ENTRY_MAX) throw new Error(tooMany);
  if (!unique.length) return [];
  const found = await db.tag.findMany({ where: { id: { in: unique }, userId }, select: { id: true } });
  if (found.length !== unique.length) throw new Error(notFound);
  return unique;
}
