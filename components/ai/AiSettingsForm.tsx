"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/ToastProvider";
import { removeAiKey, saveAiSettings } from "@/lib/actions/ai";
import { AI_MODELS, type AiStatus } from "@/lib/ai/models";
import { btn, btnAccent, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

export function AiSettingsForm({ status }: { status: AiStatus }) {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations("ai.settings");
  const tModels = useTranslations("ai.models");
  const tCommon = useTranslations("common");
  const [model, setModel] = useState<string>(status.model);
  const [apiKey, setApiKey] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasOwnKey = status.source === "user";
  const dirty = model !== status.model || apiKey.trim().length > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending || !dirty) return;
    if (!hasOwnKey && status.source !== "server" && !apiKey.trim()) return setError(t("pasteKey"));
    setPending(true);
    setError(null);
    const result = await saveAiSettings({ model, apiKey: apiKey.trim() || undefined });
    setPending(false);
    if (!result.ok) return setError(result.error);
    setApiKey("");
    toast(t("saved"));
    router.refresh();
  };

  const remove = async () => {
    setPending(true);
    await removeAiKey();
    setPending(false);
    toast(t("keyRemoved"));
    router.refresh();
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <div
        className={`flex items-center gap-2.5 rounded-field px-3.5 py-3 text-[13.5px] ${status.available ? "bg-pos-soft text-pos" : "bg-surface-2 text-muted"}`}
      >
        <Icon name="sparkle" size={16} />
        {status.source === "user" && <span>{t("statusUser", { hint: status.keyHint ?? "" })}</span>}
        {status.source === "server" && <span>{t("statusServer")}</span>}
        {!status.available && <span>{t("statusOff")}</span>}
      </div>

      <FieldSelect
        id="ai-model"
        label={t("model")}
        value={model}
        onChange={setModel}
        options={AI_MODELS.map((m) => ({ value: m.id, label: m.label, sublabel: tModels(m.id) }))}
      />

      {status.canEdit && (
        <div className={field}>
          <label className={fieldLabel} htmlFor="ai-key">
            {hasOwnKey ? t("changeKey") : t("key")}
            <a
              href="https://console.anthropic.com/settings/keys"
              target="_blank"
              rel="noreferrer"
              className="text-[12.5px] font-semibold text-accent-soft-text hover:underline"
            >
              {t("createKey")}
            </a>
          </label>
          <div className={inputWrap}>
            <input
              id="ai-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              className={input}
              placeholder="sk-ant-…"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
            />
          </div>
          <p className="text-[12.5px] leading-relaxed text-faint">{t("keyHelp")}</p>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] font-semibold text-neg">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2.5">
        <button type="submit" className={btnAccent} disabled={pending || !dirty}>
          {pending ? t("verifying") : tCommon("actions.save")}
        </button>
        {hasOwnKey && (
          <button type="button" className={btn} onClick={remove} disabled={pending}>
            {t("removeKey")}
          </button>
        )}
      </div>
    </form>
  );
}
