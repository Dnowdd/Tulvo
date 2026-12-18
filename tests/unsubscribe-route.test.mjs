import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWithStubs } from "./fixtures/fake-prisma.mjs";

const stubs = {
  "next-intl/server": `export const getTranslations = async ({ namespace }) => (key, values) =>
    namespace + "." + key + (values ? JSON.stringify(values) : "");`,
  "@/lib/reminders": "export const unsubscribeSecret = () => 'secret';",
  "@/lib/email": "export const appUrl = () => 'https://app.test';",
  "@/lib/prisma": "export const prisma = new Proxy({}, { get: (_, key) => globalThis.unsubscribeFixture.db[key] });",
};
const route = await loadWithStubs("../../app/api/lembretes/cancelar/route.ts", stubs);
const { signUnsubscribeToken, verifyUnsubscribeToken } = await loadWithStubs("../../lib/unsubscribe-token.ts", {});

function fixture({ locale = "en-US", failing = false } = {}) {
  const upserts = [];
  globalThis.unsubscribeFixture = {
    db: {
      notificationPreference: {
        upsert: async (args) => {
          if (failing) throw new Error("down");
          upserts.push(args);
          return { locale };
        },
      },
    },
  };
  return upserts;
}

const url = (token) => `https://app.test/api/lembretes/cancelar?token=${encodeURIComponent(token)}`;
const token = (kind, userId = "u1") => signUnsubscribeToken({ userId, kind }, "secret");

test("a kind link turns off only that kind and offers turning off every email reminder", async () => {
  const upserts = fixture();
  const response = await route.GET(new Request(url(token("budgets"))));
  assert.equal(response.status, 200);
  assert.equal(upserts.length, 1);
  assert.deepEqual(upserts[0].where, { userId: "u1" });
  assert.deepEqual(upserts[0].update, { kindBudgets: false });
  assert.deepEqual(upserts[0].create, { userId: "u1", kindBudgets: false });
  const html = await response.text();
  assert.match(html, /reminders\.unsubscribe\.kindTitle\{&quot;group&quot;:&quot;Budgets&quot;\}|kindTitle/);
  const action = /action="([^"]+)"/.exec(html)?.[1];
  assert.ok(action);
  const allToken = new URL(action.replaceAll("&amp;", "&"), "https://app.test").searchParams.get("token");
  assert.deepEqual(verifyUnsubscribeToken(allToken, "secret"), { userId: "u1", kind: "digest" });
});

test("each reminder kind maps to its own preference column", async () => {
  const upserts = fixture();
  for (const kind of ["bills", "budgets", "goals"]) await route.GET(new Request(url(token(kind))));
  assert.deepEqual(
    upserts.map(({ update }) => update),
    [{ kindBills: false }, { kindBudgets: false }, { kindGoals: false }],
  );
});

test("a link from before this change still turns off the whole email digest and has no secondary action", async () => {
  const upserts = fixture();
  const response = await route.GET(new Request(url(token("digest"))));
  assert.equal(response.status, 200);
  assert.deepEqual(upserts[0].update, { emailEnabled: false });
  assert.deepEqual(upserts[0].create, { userId: "u1", emailEnabled: false });
  assert.doesNotMatch(await response.text(), /<form/);
});

test("the secondary action from the landing page turns off all email and shows the confirmation", async () => {
  const upserts = fixture();
  const body = new URLSearchParams({ source: "page" });
  const response = await route.POST(new Request(url(token("digest")), { method: "POST", body }));
  assert.equal(response.status, 200);
  assert.deepEqual(upserts[0].update, { emailEnabled: false });
  const html = await response.text();
  assert.match(html, /doneTitle/);
  assert.doesNotMatch(html, /<form/);
});

test("one-click POST from mail clients applies the scoped change without a body", async () => {
  const upserts = fixture();
  const response = await route.POST(
    new Request(url(token("goals")), {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "List-Unsubscribe=One-Click",
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "");
  assert.deepEqual(upserts[0].update, { kindGoals: false });
});

test("forged, unknown-kind and failing links change nothing", async () => {
  const upserts = fixture();
  const valid = token("bills");
  const forged = valid.slice(0, -1) + (valid.endsWith("A") ? "B" : "A");
  const unknown = token("everything");
  for (const bad of [forged, unknown, "garbage"]) {
    const response = await route.GET(new Request(url(bad)));
    assert.equal(response.status, 400);
    assert.equal((await route.POST(new Request(url(bad), { method: "POST" }))).status, 400);
  }
  assert.deepEqual(upserts, []);
  fixture({ failing: true });
  assert.equal((await route.GET(new Request(url(token("bills"))))).status, 400);
});
