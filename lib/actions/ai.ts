"use server";

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { revalidatePath } from "next/cache";
import * as z from "zod/v4";
import { describeAiError, getAiClient } from "@/lib/ai/client";
import { encryptSecret } from "@/lib/ai/crypto";
import { isAiModel } from "@/lib/ai/models";
import { todayIso } from "@/lib/dates";
import { isDemoEmail } from "@/lib/demo-config";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export async function saveAiSettings(input: { model: string; apiKey?: string }): Promise<Result<null>> {
  const user = await requireUser();
  if (isDemoEmail(user.email)) return { ok: false, error: "A conta de demonstração não pode guardar chaves." };
  if (!isAiModel(input.model)) return { ok: false, error: "Modelo inválido." };

  const apiKey = input.apiKey?.trim();
  let encrypted: { apiKeyEncrypted: string; apiKeyHint: string } | null = null;
  if (apiKey) {
    if (!/^sk-ant-[\w-]{20,200}$/.test(apiKey)) return { ok: false, error: "Isso não parece uma chave da Anthropic." };
    try {
      await new Anthropic({ apiKey, maxRetries: 1, timeout: 20_000 }).models.retrieve(input.model);
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError)
        return {
          ok: false,
          error: "A Anthropic recusou essa chave. Confira se ela foi copiada inteira e se está ativa.",
        };
      return { ok: false, error: describeAiError(error) };
    }
    encrypted = { apiKeyEncrypted: encryptSecret(apiKey), apiKeyHint: apiKey.slice(-4) };
  }

  await prisma.aiSettings.upsert({
    where: { userId: user.id },
    create: { userId: user.id, model: input.model, ...encrypted },
    update: { model: input.model, ...encrypted },
  });
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

export async function removeAiKey(): Promise<Result<null>> {
  const user = await requireUser();
  await prisma.aiSettings.updateMany({
    where: { userId: user.id },
    data: { apiKeyEncrypted: null, apiKeyHint: null },
  });
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

const DraftSchema = z.object({
  kind: z.enum(["SAIDA", "ENTRADA"]),
  description: z.string(),
  amount: z.number(),
  date: z.string(),
  payment: z.enum(["account", "card"]),
  accountId: z.string().nullable(),
  cardId: z.string().nullable(),
  categoryId: z.string().nullable(),
});

export type TransactionDraft = z.infer<typeof DraftSchema>;

function stopProblem(response: { stop_reason: string | null }) {
  if (response.stop_reason === "refusal") return "A IA recusou esse pedido.";
  if (response.stop_reason === "max_tokens") return "A resposta da IA ficou incompleta. Tente de novo.";
  return null;
}

export async function draftTransactionFromText(text: string): Promise<Result<TransactionDraft>> {
  const user = await requireUser();
  const input = text.trim();
  if (input.length < 3 || input.length > 300)
    return { ok: false, error: "Descreva o lançamento em até 300 caracteres." };
  const ai = await getAiClient(user);
  if (!ai) return { ok: false, error: "Configure a IA em Minha conta para usar isso." };

  const [accounts, categories, cards] = await Promise.all([
    prisma.bankAccount.findMany({
      where: { userId: user.id, archivedAt: null },
      select: { id: true, name: true, bank: true },
    }),
    prisma.category.findMany({ where: { userId: user.id }, select: { id: true, name: true, kind: true } }),
    prisma.creditCard.findMany({ where: { userId: user.id, archivedAt: null }, select: { id: true, name: true } }),
  ]);

  const today = todayIso();
  const system = [
    "You turn a short Brazilian Portuguese note about money into a draft entry for a personal finance app.",
    `Today is ${today} (America/Sao_Paulo). Resolve relative dates like "ontem" or "sexta passada" against it and answer with YYYY-MM-DD.`,
    "kind is SAIDA for spending and ENTRADA for income. amount is positive, in BRL, with cents as decimals.",
    "description is a short title in Portuguese with the first letter capitalized, without the amount or date.",
    'Use payment "card" only when the note mentions a credit card or one of the cards below; otherwise "account".',
    "Pick ids only from the lists below. Use null when nothing fits. Prefer a category whose kind matches the entry.",
    `Accounts: ${JSON.stringify(accounts)}`,
    `Cards: ${JSON.stringify(cards)}`,
    `Categories: ${JSON.stringify(categories)}`,
  ].join("\n");

  try {
    const response = await ai.client.messages.parse({
      model: ai.model,
      max_tokens: 4000,
      system,
      output_config: { effort: "low", format: zodOutputFormat(DraftSchema) },
      messages: [{ role: "user", content: input }],
    });
    const problem = stopProblem(response);
    if (problem) return { ok: false, error: problem };
    const draft = response.parsed_output;
    if (!draft) return { ok: false, error: "Não entendi esse lançamento. Tente com mais detalhes." };

    const ids = (list: { id: string }[], id: string | null) => (id && list.some((item) => item.id === id) ? id : null);
    const amount = Math.round(Math.abs(draft.amount) * 100) / 100;
    return {
      ok: true,
      data: {
        kind: draft.kind,
        description: draft.description.trim().slice(0, 80),
        amount: Number.isFinite(amount) ? amount : 0,
        date: /^\d{4}-\d{2}-\d{2}$/.test(draft.date) ? draft.date : today,
        payment: draft.payment === "card" && ids(cards, draft.cardId) ? "card" : "account",
        accountId: ids(accounts, draft.accountId),
        cardId: ids(cards, draft.cardId),
        categoryId: ids(categories, draft.categoryId),
      },
    };
  } catch (error) {
    return { ok: false, error: describeAiError(error) };
  }
}

const SuggestionSchema = z.object({
  items: z.array(z.object({ key: z.string(), categoryId: z.string().nullable() })),
});

export async function suggestCategories(
  rows: { key: string; description: string; amount: number }[],
): Promise<Result<Record<string, string>>> {
  const user = await requireUser();
  if (rows.length === 0) return { ok: true, data: {} };
  if (rows.length > 300) return { ok: false, error: "Envie no máximo 300 lançamentos por vez." };
  const ai = await getAiClient(user);
  if (!ai) return { ok: false, error: "Configure a IA em Minha conta para usar isso." };

  const categories = await prisma.category.findMany({
    where: { userId: user.id },
    select: { id: true, name: true, kind: true },
  });
  const known = new Map(categories.map((category) => [category.id, category]));
  const payload = rows.map((row) => ({
    key: row.key,
    description: row.description.slice(0, 120),
    amount: Math.round(row.amount * 100) / 100,
  }));

  try {
    const response = await ai.client.messages.parse({
      model: ai.model,
      max_tokens: 16000,
      system: [
        "You categorize Brazilian bank statement lines for a personal finance app.",
        "Negative amounts are spending, positive amounts are income. Match the category kind to the sign.",
        "Return one item per input key. Use null when you are not reasonably sure.",
        `Categories: ${JSON.stringify(categories)}`,
      ].join("\n"),
      output_config: { effort: "low", format: zodOutputFormat(SuggestionSchema) },
      messages: [{ role: "user", content: JSON.stringify(payload) }],
    });
    const problem = stopProblem(response);
    if (problem) return { ok: false, error: problem };
    const keys = new Set(rows.map((row) => row.key));
    const result: Record<string, string> = {};
    for (const item of response.parsed_output?.items ?? []) {
      if (item.categoryId && keys.has(item.key) && known.has(item.categoryId)) result[item.key] = item.categoryId;
    }
    return { ok: true, data: result };
  } catch (error) {
    return { ok: false, error: describeAiError(error) };
  }
}
