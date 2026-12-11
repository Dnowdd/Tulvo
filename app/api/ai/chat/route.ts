import * as z from "zod/v4";
import { runAssistant } from "@/lib/ai/assistant";
import { describeAiError, getAiClient } from "@/lib/ai/client";
import { auth } from "@/lib/auth";

export const maxDuration = 120;

const Body = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }))
    .min(1)
    .max(30)
    .refine((turns) => turns[0].role === "user" && turns[turns.length - 1].role === "user"),
});

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Faça login para usar o assistente." }, { status: 401 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Mensagem inválida." }, { status: 400 });

  const ai = await getAiClient(session.user);
  if (!ai) return Response.json({ error: "Configure a IA em Minha conta para usar o assistente." }, { status: 409 });

  try {
    const result = await runAssistant(ai.client, ai.model, session.user, parsed.data.messages);
    if (!result.ok) return Response.json({ error: result.error }, { status: 422 });
    return Response.json({ reply: result.text });
  } catch (error) {
    console.error("assistant failed", error);
    return Response.json({ error: describeAiError(error) }, { status: 502 });
  }
}
