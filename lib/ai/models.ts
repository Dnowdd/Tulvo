export const AI_MODELS = [
  {
    id: "claude-haiku-5-5",
    label: "Claude Haiku 5.5",
    description: "Rápido e muito barato. Ótimo para o dia a dia.",
  },
  {
    id: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    description: "Mais cuidadoso nas análises, custa cerca de 20 vezes mais.",
  },
  {
    id: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    description: "O mais capaz. Para perguntas difíceis, com custo maior.",
  },
] as const;

export type AiModelId = (typeof AI_MODELS)[number]["id"];

export const DEFAULT_AI_MODEL: AiModelId = "claude-haiku-5-5";

export function isAiModel(value: string): value is AiModelId {
  return AI_MODELS.some((model) => model.id === value);
}

export interface AiStatus {
  available: boolean;
  source: "user" | "server" | null;
  model: AiModelId;
  keyHint: string | null;
  canEdit: boolean;
}
