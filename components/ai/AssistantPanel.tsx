"use client";

import { Fragment, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { AI_MODELS, type AiStatus } from "@/lib/ai/models";
import { iconBtn } from "@/lib/ui";

type Turn = { role: "user" | "assistant"; content: string };

const SUGGESTIONS = [
  "Quanto gastei este mês?",
  "Onde eu poderia economizar?",
  "Compare meus gastos com o mês passado",
  "Como estão minhas metas?",
];

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className="font-semibold text-text">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

function RichText({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="flex flex-col gap-2.5">
      {blocks.map((block, i) => {
        const lines = block.split("\n").filter(Boolean);
        if (lines.length > 0 && lines.every((line) => /^\s*[-•]\s+/.test(line))) {
          return (
            <ul key={i} className="flex list-disc flex-col gap-1 pl-5 marker:text-faint">
              {lines.map((line, j) => (
                <li key={j}>{inline(line.replace(/^\s*[-•]\s+/, ""))}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={i} className="whitespace-pre-line">
            {inline(block)}
          </p>
        );
      })}
    </div>
  );
}

export function AssistantPanel({ status, onClose }: { status: AiStatus; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const model = AI_MODELS.find((m) => m.id === status.model);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, []);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [turns, pending]);

  const ask = async (question: string) => {
    const content = question.trim();
    if (!content || pending) return;
    const next: Turn[] = [...turns, { role: "user", content }];
    setTurns(next);
    setDraft("");
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next.slice(-20) }),
      });
      const data = (await response.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (!response.ok || !data.reply) throw new Error(data.error ?? "O assistente não respondeu. Tente de novo.");
      setTurns([...next, { role: "assistant", content: data.reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "O assistente não respondeu. Tente de novo.");
      setTurns(turns);
      setDraft(content);
    } finally {
      setPending(false);
      field.current?.focus();
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void ask(draft);
  };

  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void ask(draft);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="assistant-title"
      onClose={() => !dialog.current?.open && onClose()}
      onClick={(event) => event.target === dialog.current && dialog.current?.close()}
      className="fixed inset-0 m-0 ml-auto h-dvh max-h-none w-full max-w-none bg-transparent p-0 font-ui text-text backdrop:bg-black/30 backdrop:backdrop-blur-[2px] sm:w-[440px]"
    >
      <div className="flex h-full flex-col border-l border-border bg-surface shadow-popover motion-safe:animate-fade">
        <header className="flex items-center gap-3 border-b border-border px-5 py-4">
          <span className="flex size-9 items-center justify-center rounded-field bg-accent-soft text-accent-soft-text">
            <Icon name="sparkle" size={18} />
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <h2 id="assistant-title" className="font-display text-lg font-bold">
              Assistente
            </h2>
            <p className="truncate text-xs text-faint">
              {status.available ? `${model?.label ?? status.model}, lendo os seus dados` : "Desligado"}
            </p>
          </div>
          {turns.length > 0 && (
            <button type="button" className={`${iconBtn} size-9`} onClick={() => setTurns([])} title="Nova conversa">
              <Icon name="refresh" size={16} />
            </button>
          )}
          <button type="button" className={`${iconBtn} size-9`} onClick={() => dialog.current?.close()} title="Fechar">
            <Icon name="close" size={16} />
          </button>
        </header>

        {!status.available ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
            <span className="flex size-12 items-center justify-center rounded-[14px] bg-accent-soft text-accent-soft-text">
              <Icon name="sparkle" size={24} />
            </span>
            <p className="font-semibold">Pergunte qualquer coisa sobre o seu dinheiro</p>
            <p className="text-sm leading-relaxed text-muted">
              Para ligar o assistente, cole uma chave da API da Anthropic e escolha o modelo. O uso é cobrado na sua
              conta da Anthropic, e o Claude Haiku custa centavos por mês.
            </p>
            {status.canEdit ? (
              <Link
                href="/conta"
                onClick={() => dialog.current?.close()}
                className="mt-1 inline-flex h-10 items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text"
              >
                Configurar a IA
              </Link>
            ) : (
              <p className="text-sm text-faint">A IA não está disponível na conta de demonstração.</p>
            )}
          </div>
        ) : (
          <>
            <div ref={list} className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-5" aria-live="polite">
              {turns.length === 0 && (
                <div className="flex flex-col gap-3">
                  <p className="text-sm leading-relaxed text-muted">
                    Eu consulto suas contas, cartões, metas e lançamentos para responder. Não altero nada.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {SUGGESTIONS.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => void ask(suggestion)}
                        className="cursor-pointer rounded-[18px] border border-border bg-surface-2 px-3.5 py-2 text-left text-[13px] font-medium text-text transition hover:border-border-strong hover:bg-surface-hover"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {turns.map((turn, i) =>
                turn.role === "user" ? (
                  <div
                    key={i}
                    className="ml-auto max-w-[85%] rounded-[16px] rounded-br-md bg-accent px-3.5 py-2.5 text-[14px] leading-relaxed whitespace-pre-line text-accent-text"
                  >
                    {turn.content}
                  </div>
                ) : (
                  <div key={i} className="max-w-[95%] text-[14px] leading-relaxed text-muted">
                    <RichText text={turn.content} />
                  </div>
                ),
              )}
              {pending && (
                <div className="flex items-center gap-2 text-[13px] text-faint">
                  <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  Consultando seus dados…
                </div>
              )}
              {error && (
                <div
                  role="alert"
                  className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] font-semibold text-neg"
                >
                  {error}
                </div>
              )}
            </div>

            <form
              onSubmit={submit}
              className="border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            >
              <div className="flex items-end gap-2 rounded-field border border-border bg-surface-2 p-1.5 pl-3.5 transition focus-within:border-accent focus-within:bg-surface focus-within:ring-4 focus-within:ring-accent-soft">
                <label htmlFor="assistant-input" className="sr-only">
                  Sua pergunta
                </label>
                <textarea
                  ref={field}
                  id="assistant-input"
                  rows={1}
                  maxLength={2000}
                  autoFocus
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={onKey}
                  placeholder="Pergunte sobre suas finanças…"
                  className="[field-sizing:content] max-h-32 min-h-9 flex-1 resize-none bg-transparent py-2 text-[14px] text-text outline-none placeholder:text-faint"
                />
                <button
                  type="submit"
                  disabled={pending || !draft.trim()}
                  aria-label="Enviar"
                  className="flex size-9 flex-none cursor-pointer items-center justify-center rounded-[10px] bg-accent text-accent-text transition disabled:cursor-default disabled:opacity-40"
                >
                  <Icon name="send" size={16} />
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </dialog>
  );
}
