import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { IntlMessageFormat } from "intl-messageformat";

const root = new URL("../messages/", import.meta.url);
const locales = ["pt-BR", "en-US"];

function load(locale) {
  const dir = new URL(`${locale}/`, root);
  return Object.fromEntries(
    readdirSync(dir)
      .filter((file) => file.endsWith(".json"))
      .map((file) => [file.slice(0, -5), JSON.parse(readFileSync(new URL(file, dir), "utf8"))]),
  );
}

function leaves(object, prefix = "") {
  return Object.entries(object).flatMap(([key, value]) =>
    value && typeof value === "object" ? leaves(value, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

const messages = Object.fromEntries(locales.map((locale) => [locale, load(locale)]));

test("every locale has the same message keys", () => {
  const [base, ...rest] = locales.map((locale) => leaves(messages[locale]).sort());
  for (const keys of rest) assert.deepEqual(keys, base);
});

test("every locale registers the same namespaces in its index", () => {
  for (const locale of locales) {
    const index = readFileSync(new URL(`${locale}/index.ts`, root), "utf8");
    for (const ns of Object.keys(messages[locale]))
      assert.match(index, new RegExp(`import ${ns} from "\\./${ns}\\.json"`));
  }
});

test("every message is valid ICU", () => {
  for (const locale of locales) {
    for (const key of leaves(messages[locale])) {
      const raw = key.split(".").reduce((node, part) => node[part], messages[locale]);
      assert.doesNotThrow(() => new IntlMessageFormat(raw, locale), `${locale} ${key}`);
    }
  }
});
