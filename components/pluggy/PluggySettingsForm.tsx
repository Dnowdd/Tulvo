"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/ToastProvider";
import { removePluggySettings, savePluggySettings } from "@/lib/actions/pluggy";
import type { PluggyStatus } from "@/lib/pluggy/config";
import { btn, btnAccent, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";
const link = "text-[12.5px] font-semibold text-accent-soft-text hover:underline";

export function PluggySettingsForm({ status }: { status: PluggyStatus }) {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations("pluggy.settings");
  const [clientId, setClientId] = useState(status.clientId ?? "");
  const [clientSecret, setClientSecret] = useState("");
  const [itemIds, setItemIds] = useState(status.itemIds.join("\n"));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    const result = await savePluggySettings({ clientId, clientSecret: clientSecret || undefined, itemIds });
    setPending(false);
    if (!result.ok) return setError(result.error);
    setClientSecret("");
    toast(t("connectedToast", { count: result.data.accounts }));
    router.refresh();
  };

  const remove = async () => {
    setPending(true);
    await removePluggySettings();
    setPending(false);
    setClientId("");
    setItemIds("");
    toast(t("disconnectedToast"));
    router.refresh();
  };

  return (
    <form id="meu-pluggy" className="flex scroll-mt-24 flex-col gap-4" onSubmit={submit}>
      <div
        className={`flex items-center gap-2.5 rounded-field px-3.5 py-3 text-[13.5px] ${status.configured ? "bg-pos-soft text-pos" : "bg-surface-2 text-muted"}`}
      >
        <Icon name="plug" size={16} />
        {status.configured ? (
          <span>{t("connected", { count: status.itemIds.length })}</span>
        ) : (
          <span>{t("disconnected")}</span>
        )}
      </div>

      <div className={field}>
        <label className={fieldLabel} htmlFor="pluggy-client-id">
          {t("clientId")}
          <a
            href="https://docs.pluggy.ai/docs/guides/meu-pluggy-personal-use"
            target="_blank"
            rel="noreferrer"
            className={link}
          >
            {t("howToGet")}
          </a>
        </label>
        <div className={inputWrap}>
          <input
            id="pluggy-client-id"
            autoComplete="off"
            spellCheck={false}
            className={input}
            placeholder="00000000-0000-0000-0000-000000000000"
            value={clientId}
            onChange={(event) => setClientId(event.target.value)}
            required
          />
        </div>
      </div>

      <div className={field}>
        <label className={fieldLabel} htmlFor="pluggy-secret">
          {status.configured ? t("changeSecret") : t("clientSecret")}
        </label>
        <div className={inputWrap}>
          <input
            id="pluggy-secret"
            type="password"
            autoComplete="off"
            spellCheck={false}
            className={input}
            placeholder={status.configured ? t("keepBlank") : ""}
            value={clientSecret}
            onChange={(event) => setClientSecret(event.target.value)}
            required={!status.configured}
          />
        </div>
      </div>

      <div className={field}>
        <label className={fieldLabel} htmlFor="pluggy-items">
          {t("itemIds")}
          <a href="https://meu.pluggy.ai" target="_blank" rel="noreferrer" className={link}>
            {t("openMeuPluggy")}
          </a>
        </label>
        <div className={`${inputWrap} h-auto py-2.5`}>
          <textarea
            id="pluggy-items"
            rows={3}
            spellCheck={false}
            className={`${input} min-h-18 resize-y tabular-nums`}
            placeholder={t("itemIdsPlaceholder")}
            value={itemIds}
            onChange={(event) => setItemIds(event.target.value)}
            required
          />
        </div>
        <p className="text-[12.5px] leading-relaxed text-faint">{t("itemIdsHelp")}</p>
      </div>

      {error && (
        <div role="alert" className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] font-semibold text-neg">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2.5">
        <button type="submit" className={btnAccent} disabled={pending}>
          {pending ? t("verifying") : t("saveAndTest")}
        </button>
        {status.configured && (
          <button type="button" className={btn} onClick={remove} disabled={pending}>
            {t("disconnect")}
          </button>
        )}
      </div>
    </form>
  );
}
