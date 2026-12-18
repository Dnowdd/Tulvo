import type { Prisma } from "@/lib/generated/prisma/client";

export async function attachRuleTags(
  tx: Pick<Prisma.TransactionClient, "tag">,
  target: "transaction" | "cardExpense",
  assignments: ReadonlyMap<string, readonly string[]>,
) {
  const entriesByTag = new Map<string, string[]>();
  for (const [entryId, tagIds] of assignments) {
    for (const tagId of tagIds) entriesByTag.set(tagId, [...(entriesByTag.get(tagId) ?? []), entryId]);
  }
  for (const [tagId, entryIds] of [...entriesByTag].sort(([left], [right]) => left.localeCompare(right))) {
    const connect = entryIds.map((id) => ({ id }));
    await tx.tag.update({
      where: { id: tagId },
      data: target === "transaction" ? { transactions: { connect } } : { cardExpenses: { connect } },
      select: { id: true },
    });
  }
}
