import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

async function load(path) {
  const { outputFiles } = buildSync({
    entryPoints: [fileURLToPath(new URL(path, import.meta.url))],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);
}

const core = await load("../lib/reminders-core.ts");
const { signUnsubscribeToken, verifyUnsubscribeToken, UNSUBSCRIBE_TTL_MS } = await load("../lib/unsubscribe-token.ts");
const { isCronAuthorized } = await load("../lib/cron-auth.ts");

const headers = (values) => ({ get: (name) => values[name.toLowerCase()] ?? null });

test("dedupe keys carry the period only when there is one", () => {
  assert.equal(core.reminderKey("goal-1"), "goal-1");
  assert.equal(core.reminderKey("goal-1", null), "goal-1");
  assert.equal(core.reminderKey("card-9", "2026-12-20"), "card-9:2026-12-20");
  assert.notEqual(core.reminderKey("budget-1-over", "2026-12"), core.reminderKey("budget-1-over", "2027-01"));
});

test("notification ids map to reminder kinds", () => {
  assert.equal(core.kindOfNotification("card-1"), "bills");
  assert.equal(core.kindOfNotification("bill-1-2026-12-01"), "bills");
  assert.equal(core.kindOfNotification("subscription-cancel-1"), "bills");
  assert.equal(core.kindOfNotification("debt-1"), "bills");
  assert.equal(core.kindOfNotification("budget-1-warn"), "budgets");
  assert.equal(core.kindOfNotification("goal-1"), "goals");
  assert.equal(core.kindOfNotification("cofrinho-1"), "goals");
});

test("defaults send the email digest for bills only, push off", () => {
  const prefs = core.withDefaults(null);
  assert.equal(prefs.emailEnabled, true);
  assert.equal(prefs.pushEnabled, false);
  assert.deepEqual(core.enabledKinds(prefs), ["bills"]);
});

test("preference filtering keeps only enabled kinds", () => {
  const items = [
    { key: "a", kind: "bills" },
    { key: "b", kind: "budgets" },
    { key: "c", kind: "goals" },
  ];
  const prefs = core.withDefaults({ kindBills: false, kindBudgets: true, kindGoals: true });
  assert.deepEqual(
    core.filterByPreferences(items, prefs).map((item) => item.key),
    ["b", "c"],
  );
  assert.deepEqual(core.filterByPreferences(items, core.withDefaults({ kindBills: false })), []);
});

test("unsent filter drops delivered and repeated keys", () => {
  const items = [{ key: "a" }, { key: "b" }, { key: "a" }, { key: "c" }];
  assert.deepEqual(
    core.filterUnsent(items, ["b"]).map((item) => item.key),
    ["a", "c"],
  );
  assert.deepEqual(core.filterUnsent(items, ["a", "b", "c"]), []);
});

test("digest groups keep a fixed kind order and skip empty groups", () => {
  const items = [
    { key: "1", kind: "goals" },
    { key: "2", kind: "bills" },
    { key: "3", kind: "bills" },
  ];
  const groups = core.groupDigest(items);
  assert.deepEqual(
    groups.map((group) => group.kind),
    ["bills", "goals"],
  );
  assert.deepEqual(
    groups[0].items.map((item) => item.key),
    ["2", "3"],
  );
  assert.deepEqual(core.groupDigest([]), []);
});

test("digest window opens at the chosen Sao Paulo hour and lasts three hours", () => {
  const at = (hourUtc, minute = 0) => new Date(Date.UTC(2026, 11, 17, hourUtc, minute));
  assert.equal(core.localHour(at(11)), 8);
  assert.equal(core.inDigestWindow(at(11), 8), true);
  assert.equal(core.inDigestWindow(at(13, 59), 8), true);
  assert.equal(core.inDigestWindow(at(14), 8), false);
  assert.equal(core.inDigestWindow(at(10, 59), 8), false);
  assert.equal(core.inDigestWindow(at(2), 23), true);
});

test("channels need the preference and a way to deliver", () => {
  const prefs = core.withDefaults({ pushEnabled: true });
  assert.deepEqual(core.channelsFor(prefs, { canEmail: true, hasPushDevice: true }), ["EMAIL", "PUSH"]);
  assert.deepEqual(core.channelsFor(prefs, { canEmail: false, hasPushDevice: true }), ["PUSH"]);
  assert.deepEqual(core.channelsFor(prefs, { canEmail: true, hasPushDevice: false }), ["EMAIL"]);
  assert.deepEqual(
    core.channelsFor(core.withDefaults({ emailEnabled: false }), { canEmail: true, hasPushDevice: true }),
    [],
  );
});

test("unsubscribe token round-trips", () => {
  const token = signUnsubscribeToken({ userId: "u1", kind: "digest" }, "secret", 1000);
  assert.deepEqual(verifyUnsubscribeToken(token, "secret", 2000), { userId: "u1", kind: "digest" });
});

test("unsubscribe token rejects tampering, wrong secret and garbage", () => {
  const token = signUnsubscribeToken({ userId: "u1", kind: "digest" }, "secret", 1000);
  const [body, signature] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ u: "u2", k: "digest", e: 9e15 })).toString("base64url");
  assert.equal(verifyUnsubscribeToken(`${forged}.${signature}`, "secret", 2000), null);
  assert.equal(verifyUnsubscribeToken(`${body}.${signature.slice(0, -2)}AA`, "secret", 2000), null);
  assert.equal(verifyUnsubscribeToken(token, "other", 2000), null);
  assert.equal(verifyUnsubscribeToken(token, "", 2000), null);
  assert.equal(verifyUnsubscribeToken("nope", "secret", 2000), null);
  assert.equal(verifyUnsubscribeToken(`${token}.x`, "secret", 2000), null);
  assert.equal(verifyUnsubscribeToken(undefined, "secret", 2000), null);
});

test("unsubscribe token expires", () => {
  const token = signUnsubscribeToken({ userId: "u1", kind: "digest" }, "secret", 1000);
  assert.ok(verifyUnsubscribeToken(token, "secret", 1000 + UNSUBSCRIBE_TTL_MS));
  assert.equal(verifyUnsubscribeToken(token, "secret", 1000 + UNSUBSCRIBE_TTL_MS + 1), null);
});

test("cron auth accepts the header and the bearer form only with the right secret", () => {
  assert.equal(isCronAuthorized(headers({ "x-cron-secret": "s3cret" }), "s3cret"), true);
  assert.equal(isCronAuthorized(headers({ authorization: "Bearer s3cret" }), "s3cret"), true);
  assert.equal(isCronAuthorized(headers({ authorization: "bearer s3cret" }), "s3cret"), true);
  assert.equal(isCronAuthorized(headers({ authorization: "Bearer wrong" }), "s3cret"), false);
  assert.equal(isCronAuthorized(headers({ "x-cron-secret": "s3cre" }), "s3cret"), false);
  assert.equal(isCronAuthorized(headers({ authorization: "s3cret" }), "s3cret"), false);
  assert.equal(isCronAuthorized(headers({}), "s3cret"), false);
});

test("cron auth is closed when no secret is configured", () => {
  assert.equal(isCronAuthorized(headers({ authorization: "Bearer " }), ""), false);
  assert.equal(isCronAuthorized(headers({ "x-cron-secret": "x" }), undefined), false);
});

test("unsubscribe tokens carry a reminder kind, still accept the legacy digest kind and reject unknown kinds", () => {
  for (const kind of ["digest", "bills", "budgets", "goals"]) {
    const token = signUnsubscribeToken({ userId: "u1", kind }, "secret", 1000);
    assert.deepEqual(verifyUnsubscribeToken(token, "secret", 2000), { userId: "u1", kind });
  }
  const legacyBody = Buffer.from(JSON.stringify({ u: "u1", k: "digest", e: 5000 })).toString("base64url");
  const legacy = `${legacyBody}.${createHmac("sha256", "secret").update(legacyBody).digest("base64url")}`;
  assert.deepEqual(verifyUnsubscribeToken(legacy, "secret", 2000), { userId: "u1", kind: "digest" });
  const unknownBody = Buffer.from(JSON.stringify({ u: "u1", k: "everything", e: 5000 })).toString("base64url");
  const unknown = `${unknownBody}.${createHmac("sha256", "secret").update(unknownBody).digest("base64url")}`;
  assert.equal(verifyUnsubscribeToken(unknown, "secret", 2000), null);
});

test("every reminder kind has its own preference field", () => {
  const prefs = core.withDefaults(null);
  for (const kind of core.REMINDER_KINDS) assert.equal(typeof prefs[core.KIND_PREFERENCE_FIELD[kind]], "boolean");
  assert.equal(new Set(Object.values(core.KIND_PREFERENCE_FIELD)).size, core.REMINDER_KINDS.length);
});
