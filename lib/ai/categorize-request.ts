import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import * as z from "zod/v4";
import {
  buildCategorizePayload,
  buildCategorizeSystem,
  chunk,
  normalizeCategorizeResponse,
  type CategorizeCategory,
  type CategorizeEntry,
  type CategorySuggestion,
} from "@/lib/ai/categorize";
import type { AiModelId } from "@/lib/ai/models";

const SuggestionSchema = z.object({
  items: z.array(z.object({ key: z.string(), categoryId: z.string().nullable(), confidence: z.number() })),
});

export type CategorizeFailure = "refusal" | "incomplete" | "malformed" | { api: unknown };

export async function requestCategorySuggestions(
  ai: { client: Anthropic; model: AiModelId },
  entries: readonly CategorizeEntry[],
  categories: readonly CategorizeCategory[],
  personalNames: readonly (string | null | undefined)[],
): Promise<{ ok: true; suggestions: CategorySuggestion[] } | { ok: false; reason: CategorizeFailure }> {
  if (entries.length === 0) return { ok: true, suggestions: [] };
  const system = buildCategorizeSystem(categories);
  const suggestions: CategorySuggestion[] = [];
  for (const batch of chunk(entries)) {
    const { items, keys } = buildCategorizePayload(batch, personalNames);
    let parsed: unknown;
    try {
      const response = await ai.client.messages.parse({
        model: ai.model,
        max_tokens: 16000,
        system,
        output_config: { effort: "low", format: zodOutputFormat(SuggestionSchema) },
        messages: [{ role: "user", content: JSON.stringify(items) }],
      });
      if (response.stop_reason === "refusal") return { ok: false, reason: "refusal" };
      if (response.stop_reason === "max_tokens") return { ok: false, reason: "incomplete" };
      parsed = response.parsed_output;
    } catch (error) {
      if (error instanceof Anthropic.APIError) return { ok: false, reason: { api: error } };
      parsed = null;
    }
    const result = normalizeCategorizeResponse(parsed, keys, categories);
    if (result.malformed) return { ok: false, reason: "malformed" };
    suggestions.push(...result.suggestions);
  }
  return { ok: true, suggestions };
}
