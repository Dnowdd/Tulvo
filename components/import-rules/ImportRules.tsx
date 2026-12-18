"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ImportRuleEditor } from "@/components/import-rules/ImportRuleEditor";
import { TagChip } from "@/components/tags/TagChip";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/ToastProvider";
import { listImportRules, removeImportRule, setImportRuleEnabled } from "@/lib/actions/import-rules";
import type { ImportRuleDTO } from "@/lib/import-rules/data";
import { btn, btnAccent, card, link, page } from "@/lib/ui";

type LoadedRules = Awaited<ReturnType<typeof listImportRules>>;

export function ImportRules({ initial }: { initial: LoadedRules }) {
  const t = useTranslations("importRules");
  const actions = useTranslations("common.actions");
  const toast = useToast();
  const router = useRouter();
  const [editor, setEditor] = useState<ImportRuleDTO | "new" | null>(null);
  const [deleting, setDeleting] = useState<ImportRuleDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const rules = initial.ok ? initial.data.rules : [];

  function toggle(rule: ImportRuleDTO) {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await setImportRuleEnabled({ id: rule.id, enabled: !rule.enabled });
        if (!result.ok) setError(result.error);
        else toast(t(result.data.enabled ? "enabled" : "disabled"));
      } catch {
        setError(t("errors.save"));
      }
    });
  }

  async function remove(rule: ImportRuleDTO) {
    const result = await removeImportRule(rule.id);
    if (!result.ok) throw new Error(result.error);
    toast(t("deleted"));
  }

  function open(rule: ImportRuleDTO | "new") {
    setError(null);
    setEditor(rule);
  }

  return (
    <div className={`${page} !max-w-5xl`}>
      <PageHeader title={t("title")} sub={t("description")}>
        <Link href="/conta#import-rules" className={btn}>
          <span className="rotate-180" aria-hidden="true">
            <Icon name="chevron" size={14} />
          </span>
          {t("back")}
        </Link>
        {initial.ok && !editor && (
          <button type="button" className={btnAccent} disabled={pending} onClick={() => open("new")}>
            <Icon name="plus" size={15} />
            {t("new")}
          </button>
        )}
      </PageHeader>
      {!initial.ok ? (
        <section className={`${card} items-start gap-3`}>
          <p role="alert" className="text-sm text-neg">
            {initial.error}
          </p>
          <button
            type="button"
            className={btn}
            disabled={pending}
            onClick={() => startTransition(() => router.refresh())}
          >
            {actions("tryAgain")}
          </button>
        </section>
      ) : editor ? (
        <ImportRuleEditor
          key={editor === "new" ? "new" : editor.id}
          rule={editor === "new" ? null : editor}
          categories={initial.data.categories}
          tags={initial.data.tags}
          onCancel={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            toast(t("saved"));
          }}
        />
      ) : (
        <section className={`${card} min-w-0 gap-3`}>
          {rules.length ? (
            <>
              <h2 className="font-semibold">{t("rules")}</h2>
              {rules.length > 1 && <p className="text-sm text-muted">{t("priority")}</p>}
              {error && (
                <p role="alert" className="rounded-field bg-neg-soft p-3 text-sm text-neg">
                  {error}
                </p>
              )}
              <ul className="divide-y divide-border">
                {rules.map((rule) => (
                  <li
                    key={rule.id}
                    className="flex min-w-0 flex-wrap items-start justify-between gap-3 py-3.5 first:pt-1 last:pb-0"
                  >
                    <div className="min-w-0 flex-1 basis-56">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="text-sm font-semibold wrap-anywhere">{rule.pattern}</h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${rule.enabled ? "bg-pos-soft text-pos" : "bg-surface-2 text-muted"}`}
                        >
                          {t(rule.enabled ? "active" : "inactive")}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {t(`operator.${rule.operator}`)} · {t(`scope.${rule.scope}`)}
                      </p>
                      {rule.tags.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {rule.tags.map((tag) => (
                            <TagChip key={tag.id} name={tag.name} hue={tag.hue} />
                          ))}
                        </div>
                      )}
                      <dl className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                        {(
                          [
                            ["description", rule.description],
                            ["category", rule.category?.name],
                            ["merchant", rule.merchant?.name],
                          ] as const
                        ).map(
                          ([key, value]) =>
                            value && (
                              <div key={key} className="min-w-0">
                                <dt className="inline text-muted">{t(`target.${key}`)} </dt>
                                <dd className="inline font-medium wrap-anywhere">{value}</dd>
                              </div>
                            ),
                        )}
                      </dl>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        className={`${link} min-h-9 disabled:opacity-55`}
                        disabled={pending}
                        aria-label={t("editAria", { pattern: rule.pattern })}
                        onClick={() => open(rule)}
                      >
                        <Icon name="edit" size={14} />
                        {actions("edit")}
                      </button>
                      <button
                        type="button"
                        className={`${link} min-h-9 disabled:opacity-55`}
                        disabled={pending}
                        aria-label={t(rule.enabled ? "disableAria" : "enableAria", { pattern: rule.pattern })}
                        onClick={() => toggle(rule)}
                      >
                        {t(rule.enabled ? "disable" : "enable")}
                      </button>
                      <button
                        type="button"
                        className={`${link} min-h-9 text-neg disabled:opacity-55`}
                        disabled={pending}
                        aria-label={t("deleteAria", { pattern: rule.pattern })}
                        onClick={() => setDeleting(rule)}
                      >
                        <Icon name="trash" size={14} />
                        {actions("delete")}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="grid gap-1">
              <h2 className="font-semibold">{t("emptyTitle")}</h2>
              <p className="text-sm text-muted">{t("emptyDescription")}</p>
            </div>
          )}
        </section>
      )}
      {deleting && (
        <ConfirmDialog
          title={t("deleteTitle")}
          description={<p className="wrap-anywhere">{t("deleteDescription", { pattern: deleting.pattern })}</p>}
          confirmLabel={t("delete")}
          onConfirm={() => remove(deleting)}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
