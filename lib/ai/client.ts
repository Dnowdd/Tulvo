import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { DEFAULT_AI_MODEL, isAiModel, type AiModelId, type AiStatus } from "@/lib/ai/models";
import { decryptSecret } from "@/lib/ai/crypto";
import { isDemoEmail } from "@/lib/demo-config";
import { prisma } from "@/lib/prisma";

function serverKey() {
  return process.env.AI_SHARE_SERVER_KEY === "on" ? process.env.ANTHROPIC_API_KEY || null : null;
}

export async function getAiStatus(user: { id: string; email: string }): Promise<AiStatus> {
  const settings = await prisma.aiSettings.findUnique({ where: { userId: user.id } });
  const model = settings && isAiModel(settings.model) ? settings.model : DEFAULT_AI_MODEL;
  const canEdit = !isDemoEmail(user.email);
  if (settings?.apiKeyEncrypted && canEdit) {
    return { available: true, source: "user", model, keyHint: settings.apiKeyHint, canEdit };
  }
  if (serverKey()) return { available: true, source: "server", model, keyHint: null, canEdit };
  return { available: false, source: null, model, keyHint: null, canEdit };
}

export async function getAiClient(user: { id: string; email: string }): Promise<{
  client: Anthropic;
  model: AiModelId;
} | null> {
  const settings = await prisma.aiSettings.findUnique({ where: { userId: user.id } });
  const model = settings && isAiModel(settings.model) ? settings.model : DEFAULT_AI_MODEL;
  const own = settings?.apiKeyEncrypted && !isDemoEmail(user.email) ? decryptSecret(settings.apiKeyEncrypted) : null;
  const apiKey = own ?? serverKey();
  if (!apiKey) return null;
  return { client: new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 }), model };
}

export function describeAiError(error: unknown) {
  if (error instanceof Anthropic.AuthenticationError) return "A chave da API foi recusada. Confira em Minha conta.";
  if (error instanceof Anthropic.PermissionDeniedError) return "Sua chave não tem acesso a esse modelo.";
  if (error instanceof Anthropic.NotFoundError) return "Modelo não encontrado para essa chave.";
  if (error instanceof Anthropic.RateLimitError) return "Limite de uso da sua chave atingido. Tente em instantes.";
  if (error instanceof Anthropic.BadRequestError) {
    return /credit|balance/i.test(error.message)
      ? "Sua conta da Anthropic está sem créditos."
      : "A IA não conseguiu processar esse pedido.";
  }
  if (error instanceof Anthropic.APIConnectionError) return "Não foi possível falar com a IA agora. Tente de novo.";
  if (error instanceof Anthropic.APIError) return "A IA está indisponível no momento. Tente de novo.";
  return "Algo deu errado com a IA. Tente de novo.";
}
