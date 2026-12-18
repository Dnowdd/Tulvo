"use client";

import { useCallback, useId, useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { MerchantSelect } from "@/components/merchants/MerchantSelect";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { TagInput } from "@/components/tags/TagInput";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { listImportRules, previewImportRule, saveImportRule } from "@/lib/actions/import-rules";
import type { ImportRuleDTO } from "@/lib/import-rules/data";
import type { ImportRuleCategoryKind, ImportRuleOperator, ImportRuleScope } from "@/lib/import-rules/match";
import type { MerchantDTO } from "@/lib/merchants/types";
import { compactText } from "@/lib/merchants/match";
import { btn, btnAccent, card, field, fieldLabel, inputWrap } from "@/lib/ui";

type Categories = Extract<Awaited<ReturnType<typeof listImportRules>>, { ok: true }>["data"]["categories"];
type TagOptions = Extract<Awaited<ReturnType<typeof listImportRules>>, { ok: true }>["data"]["tags"];
type Preview = Extract<Awaited<ReturnType<typeof previewImportRule>>, { ok: true }>["data"];
type Source = Exclude<ImportRuleScope, "all">;
const scopes = ["all", "bank", "card"] as const;
const operators = ["exact", "contains"] as const;
const changeFields = ["description", "category", "merchant", "tags"] as const;
const textInput =
  "min-w-0 flex-1 rounded-sm bg-transparent text-sm text-text placeholder:text-faint focus-visible:outline-2 focus-visible:outline-accent";

function RulePreviewResults({ result }: { result: Preview }) {
  const t = useTranslations("importRules");
  const format = useFormatter();

  return (
    <div className="grid min-w-0 gap-3">
      <p role="status" className="text-sm font-semibold">
        {t("preview.summary", { count: result.affectedCount, sampled: result.sampledCount })}
      </p>
      {result.truncated && result.rows.length > 0 && (
        <p className="text-xs text-muted">{t("preview.limited", { count: result.rows.length })}</p>
      )}
      {result.rows.length > 0 && (
        <ul className="grid min-w-0 gap-2.5">
          {result.rows.map((row) => (
            <li key={row.id} className="min-w-0 rounded-field border border-border p-3">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 basis-36">
                  <p className="text-sm font-semibold wrap-anywhere">{row.description}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {t(`preview.origin.${row.origin}`)} · {t(`scope.${row.scope}`)}
                    {row.date && (
                      <>
                        {" · "}
                        <time dateTime={row.date}>
                          {format.dateTime(new Date(row.date), { dateStyle: "medium", timeZone: "UTC" })}
                        </time>
                      </>
                    )}
                  </p>
                </div>
                {row.amountCents !== null && <Money value={row.amountCents / 100} size={14} />}
              </div>
              <div className="mt-2 grid gap-2">
                {changeFields.map((key) => {
                  const change = row.changes[key];
                  if (!change) return null;
                  return (
                    <div key={key} className="grid min-w-0 gap-1.5 rounded-field bg-surface-2 p-2.5">
                      <p className="text-xs font-semibold">{t(`target.${key}`)}</p>
                      <dl className="grid grid-cols-2 gap-2.5 text-xs">
                        <div className="min-w-0">
                          <dt className="text-muted">{t("preview.before")}</dt>
                          <dd className="mt-0.5 wrap-anywhere">{change.before ?? t("emptyValue")}</dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-muted">{t("preview.after")}</dt>
                          <dd className="mt-0.5 font-semibold wrap-anywhere">{change.after ?? t("emptyValue")}</dd>
                        </div>
                      </dl>
                    </div>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ImportRuleEditor({
  rule,
  categories,
  tags,
  onCancel,
  onSaved,
}: {
  rule: ImportRuleDTO | null;
  categories: Categories;
  tags: TagOptions;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("importRules");
  const common = useTranslations("common.actions");
  const kinds = useTranslations("categories.kinds");
  const id = useId();
  const [scope, setScope] = useState<ImportRuleScope>(rule?.scope ?? "all");
  const [operator, setOperator] = useState<ImportRuleOperator>(rule?.operator ?? "contains");
  const [pattern, setPattern] = useState(rule?.pattern ?? "");
  const [description, setDescription] = useState(rule?.description ?? "");
  const [categoryId, setCategoryId] = useState(rule?.categoryId ?? "");
  const [merchant, setMerchant] = useState<MerchantDTO | null>(rule?.merchant ?? null);
  const [tagIds, setTagIds] = useState<string[]>(rule?.tags.map(({ id }) => id) ?? []);
  const [sample, setSample] = useState("");
  const [sampleScope, setSampleScope] = useState<Source>("bank");
  const [sampleKind, setSampleKind] = useState<ImportRuleCategoryKind>("DESPESA");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [previewing, startPreview] = useTransition();
  const [saving, startSave] = useTransition();
  const focusHeading = useCallback((element: HTMLHeadingElement | null) => element?.focus(), []);
  const busy = previewing || saving;
  const ready =
    compactText(pattern).length >= 2 && Boolean(description.trim() || categoryId || merchant || tagIds.length);
  const allowedCategories = categories.filter(({ kind }) => scope !== "card" || kind === "DESPESA");
  const draft = {
    id: rule?.id,
    scope,
    operator,
    pattern: pattern.trim(),
    enabled: rule?.enabled ?? true,
    description: description.trim() || null,
    categoryId: categoryId || null,
    merchantId: merchant?.id ?? null,
    tagIds,
  };
  const sampleSource = scope === "all" ? sampleScope : scope;

  function invalidatePreview() {
    setPreview(null);
    setPreviewError(null);
    setSaveError(null);
  }

  function checkPreview() {
    if (!ready || busy) return;
    setPreviewError(null);
    setPreview(null);
    startPreview(async () => {
      try {
        const result = await previewImportRule({
          ...draft,
          enabled: true,
          ...(sample.trim() && {
            sampleText: sample.trim(),
            sampleScope: sampleSource,
            sampleKind: sampleSource === "card" ? "DESPESA" : sampleKind,
          }),
        });
        if (result.ok) setPreview(result.data);
        else setPreviewError(result.error);
      } catch {
        setPreviewError(t("errors.preview"));
      }
    });
  }

  function save() {
    if (!ready || busy) return;
    setSaveError(null);
    startSave(async () => {
      try {
        const result = await saveImportRule(draft);
        if (result.ok) onSaved();
        else setSaveError(result.error);
      } catch {
        setSaveError(t("errors.save"));
      }
    });
  }

  return (
    <form
      className="grid min-w-0 items-start gap-4 lg:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <section className={`${card} gap-5`}>
        <h2 tabIndex={-1} ref={focusHeading} className="rounded-sm font-semibold">
          {t(rule ? "edit" : "new")}
        </h2>
        <fieldset className="grid min-w-0 gap-3" disabled={busy}>
          <legend className="mb-2 text-sm font-semibold">{t("conditions")}</legend>
          <div className={field}>
            <label className={fieldLabel} htmlFor={`${id}-pattern`}>
              {t("pattern")}
            </label>
            <div className={inputWrap}>
              <input
                className={textInput}
                id={`${id}-pattern`}
                maxLength={120}
                placeholder={t("patternExample")}
                value={pattern}
                required
                onChange={(event) => {
                  setPattern(event.target.value);
                  invalidatePreview();
                }}
              />
            </div>
          </div>
          <FieldSelect
            id={`${id}-operator`}
            label={t("operatorLabel")}
            value={operator}
            options={operators.map((value) => ({ value, label: t(`operator.${value}`) }))}
            onChange={(value) => {
              setOperator(value as ImportRuleOperator);
              invalidatePreview();
            }}
            hint={<p className="text-xs text-muted">{t("matchHelp")}</p>}
          />
          <FieldSelect
            id={`${id}-scope`}
            label={t("scopeLabel")}
            value={scope}
            options={scopes.map((value) => ({ value, label: t(`scope.${value}`) }))}
            onChange={(value) => {
              setScope(value as ImportRuleScope);
              if (value === "card" && categories.find(({ id }) => id === categoryId)?.kind === "RECEITA")
                setCategoryId("");
              invalidatePreview();
            }}
          />
        </fieldset>
        <fieldset className="grid min-w-0 gap-3 border-t border-border pt-3" disabled={busy}>
          <legend className="text-sm font-semibold">{t("actions")}</legend>
          <p className="text-xs text-muted">{t("targetsHelp")}</p>
          <div className={field}>
            <label className={fieldLabel} htmlFor={`${id}-description`}>
              {t("target.description")}
            </label>
            <div className={inputWrap}>
              <input
                className={textInput}
                id={`${id}-description`}
                maxLength={80}
                placeholder={t("descriptionPlaceholder")}
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                  invalidatePreview();
                }}
              />
            </div>
          </div>
          <SearchableSelect
            id={`${id}-category`}
            label={t("target.category")}
            value={categoryId}
            emptyLabel={t("keepCategory")}
            options={allowedCategories.map(({ id, name, kind }) => ({
              value: id,
              label: name,
              sublabel: kinds(kind === "RECEITA" ? "income" : "expense"),
            }))}
            onChange={(value) => {
              setCategoryId(value);
              invalidatePreview();
            }}
          />
          <MerchantSelect
            label={t("target.merchant")}
            value={merchant}
            onChange={(value) => {
              setMerchant(value);
              invalidatePreview();
            }}
          />
          <div className="grid gap-1.5">
            <TagInput
              id={`${id}-tags`}
              tags={tags}
              value={tagIds}
              onChange={(value) => {
                setTagIds(value);
                invalidatePreview();
              }}
              disabled={busy}
            />
            <p className="text-xs text-muted">{t("tagsHint")}</p>
          </div>
        </fieldset>
      </section>

      <section className={`${card} gap-4`}>
        <div>
          <h2 className="font-semibold">{t("preview.title")}</h2>
          <p className="mt-1 text-sm text-muted">{t("preview.help")}</p>
        </div>
        <fieldset className="grid min-w-0 gap-3" disabled={busy}>
          <div className={field}>
            <label className={fieldLabel} htmlFor={`${id}-sample`}>
              {t("preview.sample")}
            </label>
            <div className={inputWrap}>
              <input
                className={textInput}
                id={`${id}-sample`}
                maxLength={255}
                placeholder={t("preview.samplePlaceholder")}
                value={sample}
                onChange={(event) => {
                  setSample(event.target.value);
                  invalidatePreview();
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  checkPreview();
                }}
              />
            </div>
          </div>
          {sample.trim() && scope === "all" && (
            <FieldSelect
              id={`${id}-sample-scope`}
              label={t("preview.sampleScope")}
              value={sampleScope}
              options={(["bank", "card"] as const).map((value) => ({ value, label: t(`scope.${value}`) }))}
              onChange={(value) => {
                setSampleScope(value as Source);
                invalidatePreview();
              }}
            />
          )}
          {sample.trim() && sampleSource === "bank" && (
            <FieldSelect
              id={`${id}-sample-kind`}
              label={t("preview.sampleKind")}
              value={sampleKind}
              options={[
                { value: "DESPESA", label: kinds("expense") },
                { value: "RECEITA", label: kinds("income") },
              ]}
              onChange={(value) => {
                setSampleKind(value as ImportRuleCategoryKind);
                invalidatePreview();
              }}
            />
          )}
          <div>
            <button type="button" className={btn} disabled={!ready || busy} onClick={checkPreview}>
              <Icon name="search" size={15} />
              {t(previewing ? "preview.loading" : "preview.action")}
            </button>
          </div>
        </fieldset>
        {previewError && (
          <p role="alert" className="rounded-field bg-neg-soft p-3 text-sm text-neg">
            {previewError}
          </p>
        )}
        {preview && <RulePreviewResults result={preview} />}
      </section>
      <div className="grid gap-2 px-0.5 lg:col-span-2">
        {saveError && (
          <p role="alert" className="rounded-field bg-neg-soft p-3 text-sm text-neg">
            {saveError}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btn} disabled={busy} onClick={onCancel}>
            {common("cancel")}
          </button>
          <button type="submit" className={btnAccent} disabled={!ready || busy}>
            {common(saving ? "saving" : "save")}
          </button>
        </div>
      </div>
    </form>
  );
}
