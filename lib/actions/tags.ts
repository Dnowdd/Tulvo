"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { isValidTagName, normalizeTagName, pickTagHue, tagKey, type TagRef } from "@/lib/tag-math";
import { ownedTagIds, tagSelect } from "@/lib/tags";

export interface TagInput {
  name: string;
  hue?: number;
}

const getErrors = () => getTranslations("tags.errors");
type ErrorT = Awaited<ReturnType<typeof getErrors>>;

function parseInput(input: TagInput, t: ErrorT) {
  if (typeof input.name !== "string" || !isValidTagName(input.name)) throw new Error(t("nameLength"));
  const name = normalizeTagName(input.name);
  const hue = input.hue === undefined ? pickTagHue(name) : Math.round(input.hue);
  if (!Number.isFinite(hue) || hue < 0 || hue > 360) throw new Error(t("invalidColor"));
  return { name, normalizedName: tagKey(name), hue };
}

function isUniqueViolation(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "P2002");
}

export async function createTag(input: TagInput): Promise<TagRef> {
  const user = await requireUser();
  const t = await getErrors();
  const data = parseInput(input, t);
  try {
    // No revalidatePath: a refresh here remounts the statement and closes the modal that is creating the tag.
    return await prisma.tag.create({ data: { ...data, userId: user.id }, select: tagSelect });
  } catch (error) {
    if (isUniqueViolation(error)) throw new Error(t("duplicate", { name: data.name }));
    throw error;
  }
}

export async function updateTag(id: string, input: TagInput): Promise<TagRef> {
  const user = await requireUser();
  const t = await getErrors();
  const data = parseInput(input, t);
  try {
    const tag = await prisma.tag.update({ where: { id, userId: user.id }, data, select: tagSelect });
    revalidatePath("/", "layout");
    return tag;
  } catch (error) {
    if (isUniqueViolation(error)) throw new Error(t("duplicate", { name: data.name }));
    throw error;
  }
}

export async function deleteTag(id: string) {
  const user = await requireUser();
  await prisma.tag.deleteMany({ where: { id, userId: user.id } });
  revalidatePath("/", "layout");
}

export async function setEntryTags(source: "tx" | "card", id: string, tagIds: string[]) {
  const user = await requireUser();
  const t = await getErrors();
  const ids = await ownedTagIds(prisma, user.id, tagIds, t("tooMany"), t("notFound"));
  const where = { id, userId: user.id };
  const data = { tags: { set: ids.map((tagId) => ({ id: tagId })) } };
  try {
    if (source === "card") await prisma.cardExpense.update({ where, data, select: { id: true } });
    else await prisma.transaction.update({ where, data, select: { id: true } });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2025")
      throw new Error(t("entryNotFound"));
    throw error;
  }
  revalidatePath("/", "layout");
}
