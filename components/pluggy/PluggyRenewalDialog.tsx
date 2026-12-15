"use client";

import { useCallback, useId, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { previewPluggyRenewal, replacePluggyConnection } from "@/lib/actions/pluggy-renewal";
import { UUID_PATTERN } from "@/lib/pluggy/config";
import { btn, btnAccent, field, fieldLabel, inputWrap } from "@/lib/ui";

type Preview = Extract<Awaited<ReturnType<typeof previewPluggyRenewal>>, { ok: true }>["data"];

export function PluggyRenewalDialog({
  oldItemId,
  institution,
  onClose,
  onReplaced,
}: {
  oldItemId: string;
  institution: string;
  onClose: () => void;
  onReplaced: () => void;
}) {
  const t = useTranslations("pluggyConnections.renewal");
  const id = useId();
  const [newId, setNewId] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const returningToId = useRef(false);
  const focusPreview = useCallback((element: HTMLParagraphElement | null) => element?.focus(), []);
  const focusInput = useCallback((element: HTMLInputElement | null) => {
    if (!element || !returningToId.current) return;
    element.focus();
    returningToId.current = false;
  }, []);
  const newItemId = newId.trim().toLowerCase();
  const mappings = preview?.links.map(({ id: linkId }) => ({ linkId, sourceId: selections[linkId] ?? "" })) ?? [];
  const selectedIds = mappings.map(({ sourceId }) => sourceId).filter(Boolean);
  const duplicates = new Set(selectedIds).size !== selectedIds.length;
  const canSave = !duplicates && selectedIds.length === mappings.length;

  function submit() {
    if (busy) return;
    setError(null);

    if (!UUID_PATTERN.test(newItemId)) {
      setError(t("errors.invalidInput"));
      return;
    }
    if (newItemId === oldItemId) {
      setError(t("errors.sameId"));
      return;
    }

    startTransition(async () => {
      try {
        if (!preview) {
          const result = await previewPluggyRenewal({ oldItemId, newItemId });
          if (result.ok) setPreview(result.data);
          else setError(t(`errors.${result.error}`));
          return;
        }

        if (!canSave) return;
        const result = await replacePluggyConnection({ oldItemId, newItemId, mappings });
        if (result.ok) onReplaced();
        else setError(t(`errors.${result.error}`));
      } catch {
        setError(t("errors.providerError"));
      }
    });
  }

  function editId() {
    returningToId.current = true;
    setPreview(null);
    setSelections({});
    setError(null);
  }

  return (
    <Modal title={t("title")} description={t("description", { institution })} onClose={onClose} busy={busy} wide>
      <form
        className="grid min-w-0 gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {preview ? (
          <div className="grid min-w-0 gap-4">
            <div className="grid min-w-0 gap-1">
              {preview.institution && (
                <p className="text-sm font-semibold wrap-anywhere">
                  {t("reportedInstitution", { name: preview.institution })}
                </p>
              )}
              <p tabIndex={-1} ref={focusPreview} className="text-sm text-muted">
                {t(preview.links.length ? "mappingHelp" : "noLinks")}
              </p>
            </div>
            <fieldset disabled={busy} className="grid min-w-0 gap-3">
              {preview.links.map((destination, index) => {
                const options = preview.sources
                  .filter((source) => source.kind === destination.kind)
                  .map((source) => ({
                    value: source.id,
                    label: source.name,
                    sublabel: source.number ?? undefined,
                  }));
                return (
                  <div key={destination.id} className="grid min-w-0 gap-2 rounded-field border border-border p-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold wrap-anywhere">{destination.name}</p>
                      <p className="text-xs wrap-anywhere text-muted">
                        {t(`kind.${destination.kind}`)}
                        {destination.currentName && <> · {t("previousSource", { source: destination.currentName })}</>}
                      </p>
                    </div>
                    {options.length ? (
                      <SearchableSelect
                        id={`${id}-${index}`}
                        label={t("sourceLabel", { name: destination.name })}
                        value={selections[destination.id] ?? ""}
                        emptyLabel={t("selectSource")}
                        options={options}
                        disabled={busy}
                        onChange={(sourceId) => {
                          setError(null);
                          setSelections((current) => ({ ...current, [destination.id]: sourceId }));
                        }}
                      />
                    ) : (
                      <p className="text-sm text-neg">{t("noCompatibleSource")}</p>
                    )}
                  </div>
                );
              })}
            </fieldset>
            {duplicates && (
              <p role="status" className="text-sm text-neg">
                {t("duplicateSource")}
              </p>
            )}
          </div>
        ) : (
          <div className={field}>
            <label htmlFor={id} className={fieldLabel}>
              {t("itemId")}
            </label>
            <div className={inputWrap}>
              <input
                id={id}
                ref={focusInput}
                value={newId}
                onChange={(event) => {
                  setNewId(event.target.value);
                  setError(null);
                }}
                className="min-w-0 flex-1 rounded-sm bg-transparent text-sm text-text focus-visible:outline-2 focus-visible:outline-accent"
                aria-describedby={`${id}-help`}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                data-autofocus
                disabled={busy}
                required
              />
            </div>
            <p id={`${id}-help`} className="text-sm text-muted">
              {t("itemIdHelp")}
            </p>
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-field bg-neg-soft p-3 text-sm text-neg">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {preview && (
            <button type="button" className={btn} onClick={editId} disabled={busy}>
              {t("editId")}
            </button>
          )}
          <button type="submit" className={btnAccent} disabled={busy || (preview !== null && !canSave)}>
            {preview ? t(busy ? "saving" : "save") : t(busy ? "previewing" : "preview")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
