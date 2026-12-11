import { readFileSync, writeFileSync } from "node:fs";
import * as icons from "simple-icons";

const [, , out] = process.argv;
if (!out) throw new Error("usage: node scripts/build-merchant-catalog.mjs <migration.sql>");

const rows = JSON.parse(readFileSync(new URL("./merchant-catalog.json", import.meta.url), "utf8"));
const bySlug = new Map(
  Object.values(icons)
    .filter((i) => i && i.slug)
    .map((i) => [i.slug, i]),
);
const q = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const arr = (list) => `ARRAY[${list.map(q).join(", ")}]::TEXT[]`;

const values = rows.map(([slug, name, color, aliases]) => {
  const icon = bySlug.get(slug);
  return `(${q(`cat_${slug}`)}, NULL, ${q(name)}, ${arr(aliases)}, ${q(color)}, ${q(icon?.path ?? null)}, CURRENT_TIMESTAMP)`;
});

const sql = `INSERT INTO "merchant" ("id", "userId", "name", "aliases", "color", "iconPath", "updatedAt") VALUES
${values.join(",\n")}
ON CONFLICT ("id") DO UPDATE SET "name" = EXCLUDED."name", "aliases" = EXCLUDED."aliases", "color" = EXCLUDED."color", "iconPath" = EXCLUDED."iconPath", "updatedAt" = CURRENT_TIMESTAMP;
`;
writeFileSync(out, readFileSync(out, "utf8") + "\n" + sql);
console.log(`${rows.length} merchants, ${rows.filter(([slug]) => bySlug.has(slug)).length} with icons`);
