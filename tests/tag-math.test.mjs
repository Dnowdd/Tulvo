import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

async function load(path) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

const {
  normalizeTagName,
  tagKey,
  isValidTagName,
  pickTagHue,
  uniqueTagIds,
  findTagByName,
  aggregateTagSpend,
  TAG_HUES,
  TAG_NAME_MAX,
} = await load("../lib/tag-math.ts");

test("normalizes whitespace and strips leading hashes", () => {
  assert.equal(normalizeTagName("  trip   sp "), "trip sp");
  assert.equal(normalizeTagName("##wedding"), "wedding");
  assert.equal(normalizeTagName("\tReforma\n"), "Reforma");
  assert.equal(normalizeTagName("#"), "");
});

test("keys are case-insensitive but keep accents apart", () => {
  assert.equal(tagKey("Trip-SP"), tagKey("trip-sp"));
  assert.equal(tagKey("  #Viagem  Paraty"), "viagem paraty");
  assert.notEqual(tagKey("cafe"), tagKey("café"));
  assert.equal(tagKey("Café"), tagKey("café"));
});

test("validates name length after normalization", () => {
  assert.equal(isValidTagName("   "), false);
  assert.equal(isValidTagName("#"), false);
  assert.equal(isValidTagName("a".repeat(TAG_NAME_MAX)), true);
  assert.equal(isValidTagName("a".repeat(TAG_NAME_MAX + 1)), false);
  assert.equal(isValidTagName(`  ${"a".repeat(TAG_NAME_MAX)}  `), true);
});

test("picks a stable palette hue regardless of case", () => {
  const hue = pickTagHue("Trip-SP");
  assert.ok(TAG_HUES.includes(hue));
  assert.equal(pickTagHue("trip-sp"), hue);
  assert.equal(pickTagHue(" #TRIP-SP "), hue);
});

test("dedupes ids and drops invalid values", () => {
  assert.deepEqual(uniqueTagIds(["a", "b", "a", "", null, 3, "c"]), ["a", "b", "c"]);
});

test("finds an existing tag ignoring case and spacing", () => {
  const tags = [
    { id: "1", name: "Trip SP" },
    { id: "2", name: "Wedding" },
  ];
  assert.equal(findTagByName(tags, "  trip   sp")?.id, "1");
  assert.equal(findTagByName(tags, "WEDDING")?.id, "2");
  assert.equal(findTagByName(tags, "renovation"), undefined);
  assert.equal(findTagByName(tags, "  "), undefined);
});

test("aggregates spend per tag in cents and counts entries", () => {
  const tags = [
    { id: "trip", name: "trip", hue: 200 },
    { id: "home", name: "home", hue: 28 },
    { id: "idle", name: "idle", hue: 80 },
  ];
  const result = aggregateTagSpend(
    [
      { tagIds: ["trip"], spent: 0.1 },
      { tagIds: ["trip", "home"], spent: 0.2 },
      { tagIds: ["home", "home"], spent: 100 },
      { tagIds: ["trip"], spent: 980 },
    ],
    tags,
  );
  assert.deepEqual(
    result.map(({ id, total, count }) => ({ id, total, count })),
    [
      { id: "trip", total: 980.3, count: 3 },
      { id: "home", total: 100.2, count: 2 },
    ],
  );
});

test("refunds reduce the total and fully refunded tags are hidden", () => {
  const tags = [
    { id: "a", name: "a", hue: 1 },
    { id: "b", name: "b", hue: 2 },
  ];
  const result = aggregateTagSpend(
    [
      { tagIds: ["a"], spent: 300 },
      { tagIds: ["a"], spent: -100 },
      { tagIds: ["b"], spent: 50 },
      { tagIds: ["b"], spent: -50 },
    ],
    tags,
  );
  assert.deepEqual(
    result.map(({ id, total }) => ({ id, total })),
    [{ id: "a", total: 200 }],
  );
});

test("ties are ordered by name", () => {
  const tags = [
    { id: "z", name: "zeta", hue: 1 },
    { id: "a", name: "alpha", hue: 2 },
  ];
  const result = aggregateTagSpend(
    [
      { tagIds: ["z"], spent: 10 },
      { tagIds: ["a"], spent: 10 },
    ],
    tags,
  );
  assert.deepEqual(
    result.map((tag) => tag.id),
    ["a", "z"],
  );
});
