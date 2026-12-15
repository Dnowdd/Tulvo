"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { PluggyAlerts, type PluggyAlertsResult } from "@/components/pluggy/PluggyAlerts";
import {
  PluggyBatchConnectionStatus,
  PluggyBatchLinkStatus,
  PluggyBatchSummary,
  usePluggyBatchSync,
  type ConnectionSyncProgress,
} from "@/components/pluggy/PluggyBatchSync";
import type { ConnectionsOrigin } from "@/components/pluggy/PluggyConnectionLinks";
import { PluggyRenewalDialog } from "@/components/pluggy/PluggyRenewalDialog";
import { BankBadge } from "@/components/ui/BankBadge";
import { Icon } from "@/components/ui/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/ToastProvider";
import {
  refreshPluggyConnections,
  type loadPluggyConnections,
  type PluggyConnectionsDto,
} from "@/lib/actions/pluggy-connections";
import { btn, btnAccent, card, link, page } from "@/lib/ui";

type ConnectionItem = PluggyConnectionsDto["items"][number];
type ConnectionsLoad = Awaited<ReturnType<typeof loadPluggyConnections>>;

const statusClasses: Record<ConnectionItem["status"], string> = {
  ready: "bg-pos-soft text-pos",
  reconnect: "bg-warn-soft text-text",
  updating: "bg-accent-soft text-accent-soft-text",
  outdated: "bg-warn-soft text-text",
  partial: "bg-warn-soft text-text",
  unavailable: "bg-warn-soft text-text",
  error: "bg-neg-soft text-neg",
  unchecked: "bg-surface-2 text-muted",
};

const destinations = {
  accounts: "/contas",
  cards: "/cartoes",
  settings: "/conta#meu-pluggy",
} satisfies Record<ConnectionsOrigin, string>;

const productIcons = { bank: "wallet", card: "card", investment: "trend", loan: "debt" } as const;

function DiagnosticDate({ value }: { value: string | null }) {
  const t = useTranslations("pluggyConnections");
  const format = useFormatter();
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? (
    <time dateTime={value ?? undefined}>{format.dateTime(date, { dateStyle: "medium", timeStyle: "short" })}</time>
  ) : (
    t("unknownDate")
  );
}

function Products({ item }: { item: ConnectionItem }) {
  const t = useTranslations("pluggyConnections");

  return (
    <section className="min-w-0">
      <h3 className="text-sm font-semibold">{t("productsTitle")}</h3>
      <ul className="mt-2 divide-y divide-border rounded-field border border-border px-3">
        {item.products.map((product) => (
          <li key={product.kind} className="grid gap-x-4 gap-y-1 py-2.5 sm:grid-cols-[minmax(0,1fr)_2fr]">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span className="text-muted">
                <Icon name={productIcons[product.kind]} size={15} />
              </span>
              {t(`product.${product.kind}`)}
            </p>
            <dl className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <dt className="text-xs text-muted">{t("permissionTitle")}</dt>
                <dd className="mt-0.5 text-sm font-medium wrap-anywhere">{t(`permission.${product.permission}`)}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted">{t("collectionTitle")}</dt>
                <dd className="mt-0.5 text-sm font-medium wrap-anywhere">
                  {product.collection === "available" && product.count !== null
                    ? t("collectionCount", { count: product.count })
                    : t(`collection.${product.collection}`)}
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
      {!!item.products.some((product) => product.resources) && (
        <details className="group mt-2">
          <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 rounded-field px-1 text-sm font-medium text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
            {t("resourceDetails")}
            <span aria-hidden="true" className="rotate-90 group-open:-rotate-90 motion-safe:transition-transform">
              <Icon name="chevron" size={14} />
            </span>
          </summary>
          <ul className="grid gap-2 rounded-field bg-surface-2 px-3 py-2.5">
            {item.products.map(
              ({ kind, resources }) =>
                resources && (
                  <li key={kind}>
                    <p className="text-xs font-semibold">{t(`product.${kind}`)}</p>
                    <dl className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                      {Object.entries(resources).map(
                        ([state, count]) =>
                          count > 0 && (
                            <div key={state} className="flex flex-wrap items-baseline gap-1">
                              <dt>{t(`resourceState.${state as keyof typeof resources}`)}</dt>
                              <dd className="font-semibold text-text">{count}</dd>
                            </div>
                          ),
                      )}
                    </dl>
                  </li>
                ),
            )}
          </ul>
        </details>
      )}
      <p className="mt-2 text-xs leading-relaxed text-muted">
        {item.resourceSnapshot === "available" && item.resourcesCollectedAt ? (
          <>
            {t("resourcesCollected")} <DiagnosticDate value={item.resourcesCollectedAt} />
          </>
        ) : (
          t(`resourceSnapshot.${item.resourceSnapshot}`)
        )}
      </p>
    </section>
  );
}

function LinkedDestinations({ item, progress }: { item: ConnectionItem; progress?: ConnectionSyncProgress }) {
  const t = useTranslations("pluggyConnections");
  const outcomes = new Map(progress?.links.map((outcome) => [outcome.id, outcome]));
  return (
    <section className="min-w-0">
      <h3 className="text-sm font-semibold">{t("linkedTitle")}</h3>
      {item.links.length ? (
        <ul className="mt-2 divide-y divide-border rounded-field border border-border px-3">
          {item.links.map((destination) => {
            const outcome = outcomes.get(destination.id);
            return (
              <li key={destination.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium wrap-anywhere">
                    {destination.name}
                    {destination.last4 && (
                      <span className="ml-1.5 text-xs whitespace-nowrap text-muted">•••• {destination.last4}</span>
                    )}
                  </p>
                  <p className="text-xs text-muted">{t(`product.${destination.kind}`)}</p>
                  <p className="mt-1 text-xs text-muted">
                    {destination.lastSyncedAt ? (
                      <>
                        {t("lastSyncedAt")} <DiagnosticDate value={destination.lastSyncedAt} />
                      </>
                    ) : (
                      t("neverSynced")
                    )}
                  </p>
                  {outcome && <PluggyBatchLinkStatus result={outcome} />}
                </div>
                <Link
                  className={`${link} min-h-9 px-2`}
                  href={{
                    pathname: destination.kind === "bank" ? "/contas" : "/cartoes",
                    hash:
                      destination.kind === "bank"
                        ? `conta-${destination.destinationId}`
                        : `cartao-${destination.destinationId}`,
                  }}
                  aria-label={t("manageLinkAria", { name: destination.name })}
                >
                  {t("manageLink")}
                  <Icon name="chevron" size={13} />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-1 grid justify-items-start gap-2">
          <p className="text-sm text-muted">{t("noLinks")}</p>
          <div className="flex flex-wrap gap-1.5">
            <Link href="/contas" className={`${link} min-h-9 bg-surface-2 px-3`}>
              {t("goToAccounts")}
            </Link>
            <Link href="/cartoes" className={`${link} min-h-9 bg-surface-2 px-3`}>
              {t("goToCards")}
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}

function ConnectionDetails({
  item,
  index,
  refreshing,
  progress,
  batchActive,
  onRefresh,
  onReplace,
}: {
  item: ConnectionItem;
  index?: number;
  refreshing: boolean;
  progress?: ConnectionSyncProgress;
  batchActive: boolean;
  onRefresh: () => void;
  onReplace: () => void;
}) {
  const t = useTranslations("pluggyConnections");
  const showRenewal =
    item.status === "reconnect" || item.consentState === "expired" || item.consentState === "expiring";
  const showProviderLink =
    item.status === "reconnect" ||
    item.status === "error" ||
    item.hasResourcesPendingAuthorization ||
    item.products.some(
      (product) => product.permission === "pendingAuthorization" || product.permission === "notShared",
    );

  return (
    <div
      id={`pluggy-connection-${item.id}`}
      tabIndex={-1}
      className="grid min-w-0 scroll-mt-24 gap-4 border-t border-border pt-4"
    >
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {index !== undefined && (
            <h3 className="text-sm font-semibold">{t("connectionNumber", { number: index + 1 })}</h3>
          )}
          <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${statusClasses[item.status]}`}>
            {t(`status.${item.status}`)}
          </span>
        </div>
        {item.status !== "ready" && <p className="text-sm text-muted">{t(`statusHelp.${item.status}`)}</p>}
        {progress && <PluggyBatchConnectionStatus progress={progress} />}
        {item.hasResourcesPendingAuthorization && <p className="text-sm text-muted">{t("pendingResources")}</p>}
        <dl className="grid grid-cols-2 gap-3">
          <div>
            <dt className="text-xs text-muted">{t("providerUpdated")}</dt>
            <dd className="mt-0.5 text-sm font-medium">
              <DiagnosticDate value={item.providerUpdatedAt} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t("consentExpires")}</dt>
            <dd className="mt-0.5 text-sm font-medium">
              <DiagnosticDate value={item.consentExpiresAt} />
            </dd>
          </div>
        </dl>
        {showRenewal && (
          <section className="grid min-w-0 gap-2 rounded-field bg-warn-soft p-3 text-text">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span className="shrink-0" aria-hidden="true">
                <Icon name="calendar" size={16} />
              </span>
              {item.consentState === "expired"
                ? t("renewal.expired")
                : item.consentState === "expiring" && item.consentDaysRemaining !== null
                  ? t("renewal.expiring", { days: item.consentDaysRemaining })
                  : t("renewal.checkAccess")}
            </p>
            <p className="text-sm leading-relaxed">{t("renewal.instructions")}</p>
            <div className="flex flex-wrap gap-2">
              <a
                href="https://dashboard.pluggy.ai"
                target="_blank"
                rel="noreferrer"
                className={`${link} min-h-9 bg-surface px-3 text-text`}
              >
                {t("renewal.dashboard")}
                <Icon name="external" size={13} />
              </a>
              <button
                type="button"
                className={`${link} min-h-9 bg-surface px-3 text-text disabled:cursor-wait disabled:opacity-55`}
                onClick={onRefresh}
                disabled={refreshing || batchActive}
              >
                {t(refreshing ? "refreshing" : "renewal.checkAgain")}
              </button>
            </div>
          </section>
        )}
        <div className="flex flex-wrap gap-2">
          {showProviderLink && (
            <a
              href="https://meu.pluggy.ai"
              target="_blank"
              rel="noreferrer"
              className={`${link} min-h-9 justify-self-start bg-surface-2 px-3`}
            >
              {t("openMeuPluggy")}
              <Icon name="external" size={13} />
            </a>
          )}
          <button
            type="button"
            className={`${link} min-h-9 bg-surface-2 px-3 disabled:cursor-not-allowed disabled:opacity-55`}
            onClick={onReplace}
            disabled={batchActive || refreshing}
          >
            {t("renewal.useNewId")}
          </button>
        </div>
      </div>
      <Products item={item} />
      <LinkedDestinations item={item} progress={progress} />
    </div>
  );
}

export function PluggyConnections({
  initial,
  from,
  alerts,
}: {
  initial: ConnectionsLoad;
  from: ConnectionsOrigin;
  alerts: PluggyAlertsResult;
}) {
  const t = useTranslations("pluggyConnections");
  const router = useRouter();
  const toast = useToast();
  const inFlight = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [retrying, startRetry] = useTransition();
  const [updated, setUpdated] = useState<PluggyConnectionsDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [replacement, setReplacement] = useState<ConnectionItem | null>(null);
  const batch = usePluggyBatchSync(() => {
    setUpdated(null);
    router.refresh();
  });
  const data = updated ?? (initial.ok ? initial.data : null);
  const batchTargets = data?.items.filter((item) => item.links.length > 0).map(({ id }) => ({ itemId: id })) ?? [];
  const batchActive = batch.run?.active ?? false;
  const institutions = new Map<string, { name: string | null; items: ConnectionItem[] }>();
  for (const item of data?.items ?? []) {
    const name = item.institution;
    const key = name ? `institution:${name.toLocaleLowerCase("pt-BR")}` : `connection:${item.id}`;
    const institution = institutions.get(key);
    if (institution) institution.items.push(item);
    else institutions.set(key, { name, items: [item] });
  }

  async function refresh() {
    if (inFlight.current || batch.inFlight.current) return;
    inFlight.current = true;
    setRefreshing(true);
    setError(null);
    try {
      const result = await refreshPluggyConnections();
      if (result.ok) {
        setUpdated(result.data);
        toast(t("refreshed"));
      } else {
        setError(result.error);
      }
    } catch {
      setError(t("errors.refresh"));
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  }

  function finishReplacement() {
    setReplacement(null);
    batch.clear();
    setUpdated(null);
    setError(null);
    router.refresh();
    toast(t("renewal.replaced"));
  }

  function startBatch(targets: Parameters<typeof batch.start>[0], retry = false) {
    if (inFlight.current || replacement) return;
    setError(null);
    void batch.start(targets, retry);
  }

  return (
    <div className={`${page} !max-w-5xl`}>
      <PageHeader title={t("title")} sub={t("description")}>
        <Link href={destinations[from]} className={btn}>
          <span aria-hidden="true" className="rotate-180">
            <Icon name="chevron" size={14} />
          </span>
          {t(`back.${from}`)}
        </Link>
        {data?.enabled && data.configured && (
          <button
            type="button"
            className={batchTargets.length ? btn : btnAccent}
            disabled={refreshing || batchActive}
            onClick={() => void refresh()}
          >
            <Icon name="refresh" size={15} />
            {t(refreshing ? "refreshing" : "refresh")}
          </button>
        )}
        {batchTargets.length > 0 && (
          <button
            type="button"
            className={btnAccent}
            disabled={refreshing || batchActive}
            onClick={() => startBatch(batchTargets)}
          >
            <Icon name="arrow-down" size={15} />
            {t(batchActive ? "batch.runningButton" : "batch.fetchAll")}
          </button>
        )}
      </PageHeader>
      {!initial.ok && !data ? (
        <section className={`${card} items-start gap-3`}>
          <p role="alert" className="text-sm text-neg">
            {initial.error}
          </p>
          <button type="button" className={btn} disabled={retrying} onClick={() => startRetry(() => router.refresh())}>
            {t(retrying ? "refreshing" : "retry")}
          </button>
        </section>
      ) : data && !data.enabled ? (
        <section className={`${card} gap-2`}>
          <h2 className="font-semibold">{t("disabled.title")}</h2>
          <p className="text-sm text-muted">{t("disabled.description")}</p>
        </section>
      ) : (
        data && (
          <>
            {error && (
              <p role="alert" className="rounded-field bg-neg-soft p-3 text-sm text-neg">
                {error}
              </p>
            )}
            {batch.run && (
              <PluggyBatchSummary
                run={batch.run}
                blocked={refreshing || replacement !== null}
                onRetry={(targets) => startBatch(targets, true)}
              />
            )}
            {data.configured && (
              <PluggyAlerts
                result={alerts}
                retryBlocked={refreshing || retrying || batchActive}
                onRetry={() => startRetry(() => router.refresh())}
              />
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {data.configured && (
                <p className="text-sm text-muted">
                  {data.checkedAt ? (
                    <>
                      {t("checkedAt")} <DiagnosticDate value={data.checkedAt} />
                    </>
                  ) : (
                    t("unchecked")
                  )}
                </p>
              )}
              <Link href="/conta#meu-pluggy" className={btn}>
                {t(data.configured ? "settings" : "setup")}
              </Link>
            </div>
            {institutions.size === 0 && (
              <section className={`${card} gap-2`}>
                <h2 className="font-semibold">{t("empty.title")}</h2>
                <p className="text-sm text-muted">{t("empty.description")}</p>
              </section>
            )}
            {Array.from(institutions, ([key, { name, items }]) => (
              <section key={key} className={`${card} min-w-0 gap-4 !p-4 sm:!p-5`}>
                <div className="flex min-w-0 items-center gap-3">
                  {name ? (
                    <BankBadge bank={name} size={42} />
                  ) : (
                    <span className="grid size-10 shrink-0 place-items-center rounded-field bg-surface-2 text-muted">
                      <Icon name="plug" size={18} />
                    </span>
                  )}
                  <div className="min-w-0">
                    <h2 className="font-bold wrap-anywhere">{name ?? t("unknownInstitution")}</h2>
                    {items.length > 1 && (
                      <p className="text-xs text-muted">{t("connectionCount", { count: items.length })}</p>
                    )}
                  </div>
                </div>
                {items.map((item, index) => (
                  <ConnectionDetails
                    key={item.id}
                    item={item}
                    index={items.length > 1 ? index : undefined}
                    refreshing={refreshing}
                    progress={batch.run?.items[item.id]}
                    batchActive={batchActive}
                    onRefresh={() => void refresh()}
                    onReplace={() => setReplacement(item)}
                  />
                ))}
              </section>
            ))}
          </>
        )
      )}
      {replacement && (
        <PluggyRenewalDialog
          oldItemId={replacement.id}
          institution={replacement.institution ?? t("unknownInstitution")}
          onClose={() => setReplacement(null)}
          onReplaced={finishReplacement}
        />
      )}
    </div>
  );
}
