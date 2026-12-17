import { getLocale, getTranslations } from "next-intl/server";
import * as z from "zod/v4";
import { runAssistant } from "@/lib/ai/assistant";
import { describeAiError, getAiClient } from "@/lib/ai/client";
import { auth } from "@/lib/auth";
import { isLocale } from "@/i18n/config";

export const maxDuration = 120;

const Body = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }))
    .min(1)
    .max(30)
    .refine((turns) => turns[0].role === "user" && turns[turns.length - 1].role === "user"),
});

export async function POST(request: Request) {
  const t = await getTranslations("ai.errors");
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: t("loginRequired") }, { status: 401 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: t("invalidMessage") }, { status: 400 });

  const ai = await getAiClient(session.user);
  if (!ai) return Response.json({ error: t("configureAssistant") }, { status: 409 });

  try {
    const locale = await getLocale();
    const result = await runAssistant(
      ai.client,
      ai.model,
      session.user,
      parsed.data.messages,
      isLocale(locale) ? locale : "pt-BR",
    );
    if (!result.ok) return Response.json({ error: result.error }, { status: 422 });
    return Response.json({ reply: result.text, sources: result.sources });
  } catch (error) {
    console.error("assistant failed", error);
    return Response.json({ error: await describeAiError(error) }, { status: 502 });
  }
}
