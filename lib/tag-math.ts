export const TAG_NAME_MAX = 32;
export const TAGS_PER_ENTRY_MAX = 10;
export const TAG_HUES = [158, 256, 28, 218, 280, 340, 200, 80, 12] as const;

export interface TagRef {
  id: string;
  name: string;
  hue: number;
}

export interface TagSpend extends TagRef {
  total: number;
  count: number;
}

export interface TaggedAmount {
  tagIds: readonly string[];
  spent: number;
}

export function normalizeTagName(raw: string) {
  return raw.trim().replace(/^#+/, "").replace(/\s+/g, " ").trim();
}

export function tagKey(raw: string) {
  return normalizeTagName(raw).normalize("NFC").toLowerCase();
}

export function isValidTagName(raw: string) {
  const name = normalizeTagName(raw);
  return name.length > 0 && name.length <= TAG_NAME_MAX;
}

export function pickTagHue(raw: string) {
  const key = tagKey(raw);
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return TAG_HUES[hash % TAG_HUES.length];
}

export function uniqueTagIds(ids: readonly unknown[]) {
  const seen = new Set<string>();
  for (const id of ids) {
    if (typeof id === "string" && id && !seen.has(id)) seen.add(id);
  }
  return [...seen];
}

export function findTagByName<T extends { name: string }>(tags: readonly T[], raw: string) {
  const key = tagKey(raw);
  return key ? tags.find((tag) => tagKey(tag.name) === key) : undefined;
}

export function aggregateTagSpend(rows: readonly TaggedAmount[], tags: readonly TagRef[]): TagSpend[] {
  const cents = new Map<string, number>();
  const counts = new Map<string, number>();
  for (const row of rows) {
    const value = Math.round(row.spent * 100);
    for (const id of new Set(row.tagIds)) {
      cents.set(id, (cents.get(id) ?? 0) + value);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return tags
    .map((tag) => ({ ...tag, total: (cents.get(tag.id) ?? 0) / 100, count: counts.get(tag.id) ?? 0 }))
    .filter((tag) => tag.count > 0 && tag.total > 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}
