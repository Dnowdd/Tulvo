import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { getTranslations } from "next-intl/server";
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

export async function describeAiError(error: unknown) {
  const t = await getTranslations("ai.errors");
  if (error instanceof Anthropic.AuthenticationError) return t("authentication");
  if (error instanceof Anthropic.PermissionDeniedError) return t("permission");
  if (error instanceof Anthropic.NotFoundError) return t("modelNotFound");
  if (error instanceof Anthropic.RateLimitError) return t("rateLimit");
  if (error instanceof Anthropic.BadRequestError) {
    return /credit|balance/i.test(error.message) ? t("noCredits") : t("badRequest");
  }
  if (error instanceof Anthropic.APIConnectionError) return t("connection");
  if (error instanceof Anthropic.APIError) return t("unavailable");
  return t("generic");
}
