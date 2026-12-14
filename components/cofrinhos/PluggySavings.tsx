"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { SearchableSelect, type SearchableOption } from "@/components/ui/SearchableSelect";
import { refreshPluggySavings, updatePluggySavingsLink } from "@/lib/actions/pluggy-savings";
import type { PluggySavingsEntry, PluggySavingsLinkView, PluggySavingsPageData } from "@/lib/pluggy/savings";
import { btn, btnAccent, card } from "@/lib/ui";

const linkAction =
  "inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-text hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50";

type SavingsLinkOptions = {
  cofrinhos: SearchableOption[];
  onCreateCofrinho: () => void;
};

function SavingsInvestmentLink({
  investmentId,
  link,
  canLink,
  cofrinhos,
  onCreateCofrinho,
}: SavingsLinkOptions & {
  investmentId: string;
  link?: PluggySavingsLinkView;
  canLink: boolean;
}) {
  const t = useTranslations("cofrinhos.pluggy.links");
  const formId = useId();
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState("");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);

  async function save(cofrinhoId: string | null) {
    if (pending) return;
    setPending(true);
    setFeedback(null);
    try {
      const result = await updatePluggySavingsLink({ investmentId, cofrinhoId });
      if (!result.ok) {
        setFeedback({ text: result.error, error: true });
        return;
      }
      setEditing(false);
      setFeedback({ text: t(cofrinhoId ? "saved" : "unlinked"), error: false });
    } catch {
      setFeedback({ text: t("saveError"), error: true });
    } finally {
      setPending(false);
    }
  }

  if (!canLink && !link) return null;

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {link && <p className="text-xs wrap-anywhere text-muted">{t("linked", { name: link.cofrinhoName })}</p>}
        <button
          type="button"
          className={linkAction}
          disabled={pending}
          aria-expanded={editing}
          aria-controls={editing ? formId : undefined}
          onClick={() => {
            setSelected(link?.cofrinhoId ?? "");
            setFeedback(null);
            setEditing(!editing);
          }}
        >
          {!editing && <Icon name={link ? "edit" : "plug"} size={14} />}
          {t(editing ? "cancel" : link ? "edit" : "add")}
        </button>
      </div>

      {editing && (
        <form
          id={formId}
          className="grid gap-2 rounded-field border border-border bg-surface-2 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (canLink && selected && selected !== link?.cofrinhoId) void save(selected);
          }}
        >
          {canLink && cofrinhos.length > 0 && (
            <SearchableSelect
              label={t("cofrinho")}
              options={cofrinhos}
              value={selected}
              onChange={setSelected}
              disabled={pending}
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            {canLink &&
              (cofrinhos.length > 0 ? (
                <button
                  type="submit"
                  className={btnAccent}
                  disabled={pending || !selected || selected === link?.cofrinhoId}
                >
                  {t(pending ? "saving" : link ? "save" : "link")}
                </button>
              ) : (
                <button type="button" className={btnAccent} onClick={onCreateCofrinho}>
                  {t("create")}
                </button>
              ))}
            {link && (
              <button type="button" className={linkAction} disabled={pending} onClick={() => void save(null)}>
                {t("unlink")}
              </button>
            )}
          </div>
        </form>
      )}
      {feedback && (
        <p
          className={`text-xs ${feedback.error ? "text-neg" : "text-muted"}`}
          role={feedback.error ? "alert" : "status"}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
}

export function PluggySavingsReference({ links }: { links?: PluggySavingsLinkView[] }) {
  const t = useTranslations("cofrinhos.pluggy.links");
  if (!links?.length) return null;
  return (
    <div className="mt-3 rounded-field bg-surface-2 px-3 py-2.5">
      <a
        href="#pluggy-savings-heading"
        className="inline-flex items-center gap-1.5 rounded text-xs font-semibold text-text hover:underline focus-visible:outline-2 focus-visible:outline-accent"
      >
        <Icon name="plug" size={13} />
        {t("reportedBalance")}
      </a>
      <ul className="mt-1 space-y-0.5">
        {links.map(({ investmentId, investmentName, balance }) => (
          <li key={investmentId} className="flex flex-wrap items-center justify-between gap-x-2 text-xs text-muted">
            <span className="min-w-0 wrap-anywhere">{investmentName ?? t("investment")}</span>
            {balance === null ? t("unavailable") : <Money value={balance} size={12} weight={600} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

type SavingsRowsLinking = SavingsLinkOptions & { links: Map<string, PluggySavingsLinkView>; linkable: Set<string> };

function SavingsRows({ entries, linking }: { entries: PluggySavingsEntry[]; linking?: SavingsRowsLinking }) {
  const t = useTranslations("cofrinhos.pluggy");
  return (
    <ul className="divide-y divide-border">
      {entries.map(({ id, name, sourceName, balance, kind }) => {
        const link = linking?.links.get(id);
        return (
          <li className="grid gap-2 py-3" key={id}>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <p className="text-sm font-semibold wrap-anywhere text-text">
                  {name ?? t(kind === "goal" ? "goal" : "reserve")}
                </p>
                {sourceName && <p className="text-xs wrap-anywhere text-muted">{sourceName}</p>}
              </div>
              {link && link.balance === null ? (
                <span className="text-xs text-muted">{t("links.unavailable")}</span>
              ) : (
                <Money value={balance} size={15} weight={650} />
              )}
            </div>
            {linking && (
              <SavingsInvestmentLink
                investmentId={id}
                link={link}
                canLink={linking.linkable.has(id)}
                cofrinhos={linking.cofrinhos}
                onCreateCofrinho={linking.onCreateCofrinho}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function PluggySavings({
  savings: { data, links, linkableInvestments },
  cofrinhos,
  onCreateCofrinho,
}: SavingsLinkOptions & { savings: PluggySavingsPageData }) {
  const t = useTranslations("cofrinhos.pluggy");
  const format = useFormatter();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);

  async function refresh() {
    if (pending) return;
    setFeedback(null);
    setPending(true);
    try {
      const result = await refreshPluggySavings();
      if (!result.ok) setFeedback({ error: true, text: result.error });
      else if (result.data?.configured && !result.data.incomplete) setFeedback({ error: false, text: t("refreshed") });
    } catch {
      setFeedback({ error: true, text: t("refreshError") });
    } finally {
      setPending(false);
    }
  }

  const goals = data.configured ? data.investments.filter((entry) => entry.kind === "goal") : [];
  const otherFixedIncome = data.configured ? data.investments.filter((entry) => entry.kind === "fixedIncome") : [];
  const displayed = new Set(data.configured ? data.investments.map(({ id }) => id) : []);
  const unavailable = links.filter(({ investmentId }) => !displayed.has(investmentId));
  const linking = {
    links: new Map(links.map((link) => [link.investmentId, link])),
    linkable: new Set(linkableInvestments),
    cofrinhos,
    onCreateCofrinho,
  };

  return (
    <section className={card} aria-labelledby="pluggy-savings-heading" aria-busy={pending}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-soft-text">
            <Icon name="plug" size={17} />
          </span>
          <div className="min-w-0">
            <h2 id="pluggy-savings-heading" className="text-base font-semibold text-text">
              {t("title")}
            </h2>
            <p className="mt-0.5 text-sm text-muted">{t(data.configured ? "description" : "setupDescription")}</p>
          </div>
        </div>
        {data.configured ? (
          <button type="button" className={btn} onClick={() => void refresh()} disabled={pending}>
            <Icon name="refresh" size={15} />
            {t(pending ? "refreshing" : "refresh")}
          </button>
        ) : (
          <Link href="/conta" className={btn}>
            {t("setup")}
          </Link>
        )}
      </header>

      {data.configured && (
        <div className="mt-4 grid gap-4 border-t border-border pt-4">
          {feedback && (
            <p
              role={feedback.error ? "alert" : "status"}
              className={`text-sm ${feedback.error ? "text-neg" : "text-muted"}`}
            >
              {feedback.text}
            </p>
          )}
          {data.checkedAt && (
            <p className="text-xs text-muted">
              {t("checkedAt", {
                date: format.dateTime(new Date(data.checkedAt), { dateStyle: "medium", timeStyle: "short" }),
              })}
            </p>
          )}
          {data.sourceStatus.reserves === "notChecked" && <p className="text-sm text-muted">{t("notFetched")}</p>}
          {(["reserves", "investments"] as const).map((source) => {
            const status = data.sourceStatus[source];
            if (status === "notChecked" || status === "reported") return null;
            return (
              <p key={source} className="text-sm text-muted">
                {t(`sourceStatus.${source}.${status}`)}
              </p>
            );
          })}

          {data.reserves.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-text">{t("reserves")}</h3>
              <SavingsRows entries={data.reserves} />
            </div>
          )}
          {goals.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-text">{t("investments")}</h3>
              <SavingsRows entries={goals} linking={linking} />
            </div>
          )}
          {otherFixedIncome.length > 0 && (
            <details className="rounded-field border border-border px-3">
              <summary className="cursor-pointer py-3 text-sm font-semibold text-text marker:text-accent-soft-text focus-visible:outline-2 focus-visible:outline-accent">
                {t("otherInvestments", { count: otherFixedIncome.length })}
              </summary>
              <p className="pb-1 text-xs text-muted">{t("otherInvestmentsHint")}</p>
              <SavingsRows entries={otherFixedIncome} linking={linking} />
            </details>
          )}
          {unavailable.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-text">{t("links.unavailableInvestments")}</h3>
              <ul className="divide-y divide-border">
                {unavailable.map((link) => (
                  <li className="grid gap-2 py-3" key={link.investmentId}>
                    <p className="text-sm font-semibold wrap-anywhere text-text">
                      {link.investmentName ?? t("links.investment")}
                    </p>
                    <SavingsInvestmentLink
                      investmentId={link.investmentId}
                      link={link}
                      canLink={false}
                      cofrinhos={cofrinhos}
                      onCreateCofrinho={onCreateCofrinho}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
