import { getTranslations } from "next-intl/server";
import { isLocale, matchLocale, type Locale } from "@/i18n/config";
import { appUrl } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { unsubscribeSecret } from "@/lib/reminders";
import { KIND_PREFERENCE_FIELD, type ReminderKind } from "@/lib/reminders-core";
import { signUnsubscribeToken, verifyUnsubscribeToken, type UnsubscribeKind } from "@/lib/unsubscribe-token";

export const dynamic = "force-dynamic";

const escape = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Applied = { locale: Locale; kind: UnsubscribeKind; allToken: string | null };

async function apply(token: string | null): Promise<Applied | null> {
  const secret = unsubscribeSecret();
  const payload = verifyUnsubscribeToken(token, secret);
  if (!payload) return null;
  const change = payload.kind === "digest" ? { emailEnabled: false } : { [KIND_PREFERENCE_FIELD[payload.kind]]: false };
  const row = await prisma.notificationPreference
    .upsert({
      where: { userId: payload.userId },
      create: { userId: payload.userId, ...change },
      update: change,
      select: { locale: true },
    })
    .catch(() => null);
  if (!row) return null;
  return {
    locale: (isLocale(row.locale) ? row.locale : "pt-BR") as Locale,
    kind: payload.kind,
    allToken:
      payload.kind === "digest" ? null : signUnsubscribeToken({ userId: payload.userId, kind: "digest" }, secret),
  };
}

async function page(locale: Locale, result: Applied | null) {
  const t = await getTranslations({ locale, namespace: "reminders.unsubscribe" });
  const groups = await getTranslations({ locale, namespace: "reminders.email.groups" });
  const scoped = result !== null && result.kind !== "digest";
  const group = scoped ? groups(result.kind as ReminderKind) : "";
  const title = !result ? t("invalidTitle") : scoped ? t("kindTitle", { group }) : t("doneTitle");
  const body = !result ? t("invalidBody") : scoped ? t("kindBody", { group }) : t("doneBody");
  const secondary = result?.allToken
    ? `<form method="post" action="/api/lembretes/cancelar?token=${encodeURIComponent(result.allToken)}"><input type="hidden" name="source" value="page"><button type="submit">${escape(t("all"))}</button></form>`
    : "";
  const html = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escape(title)} · Tulvo</title><style>
:root{color-scheme:light dark;--bg:#f3f5f9;--surface:#fff;--text:#232935;--muted:#626876;--border:#e3e6ec;--accent:#3371c1}
@media (prefers-color-scheme:dark){:root{--bg:#12151b;--surface:#1b1f27;--text:#eceef2;--muted:#a3a9b6;--border:#2a303b;--accent:#6aa3ec}}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
main{max-width:420px;background:var(--surface);border:1px solid var(--border);border-radius:18px;padding:32px;border-top:5px solid var(--accent)}
h1{margin:0 0 10px;font-size:24px;letter-spacing:-.02em}p{margin:0 0 22px;line-height:1.6;color:var(--muted)}
a{display:inline-block;background:var(--accent);color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:12px}
form{margin:22px 0 0}button{font:inherit;font-weight:600;background:none;border:1px solid var(--border);color:var(--text);padding:10px 18px;border-radius:12px;cursor:pointer}
</style></head><body><main><h1>${escape(title)}</h1><p>${escape(body)}</p><a href="${escape(appUrl())}">${escape(t("open"))}</a>${secondary}</main></body></html>`;
  return new Response(html, {
    status: result ? 200 : 400,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request) {
  const result = await apply(new URL(request.url).searchParams.get("token"));
  return page(result?.locale ?? matchLocale(request.headers.get("accept-language")), result);
}

export async function POST(request: Request) {
  const result = await apply(new URL(request.url).searchParams.get("token"));
  const fromPage = (await request.formData().catch(() => null))?.get("source") === "page";
  if (fromPage) return page(result?.locale ?? matchLocale(request.headers.get("accept-language")), result);
  return new Response(null, { status: result ? 200 : 400 });
}
