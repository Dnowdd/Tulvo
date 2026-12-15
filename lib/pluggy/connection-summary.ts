import { UUID_PATTERN } from "./config";
import { pluggyToday } from "./statement";
import { pluggySyncIssue } from "./sync-status";

const itemStatuses = [
  "ready",
  "reconnect",
  "updating",
  "outdated",
  "partial",
  "unavailable",
  "error",
  "unchecked",
] as const;
const productKinds = ["bank", "card", "investment", "loan"] as const;
const permissions = [
  "granted",
  "notShared",
  "unavailable",
  "temporarilyUnavailable",
  "pendingAuthorization",
  "unknown",
] as const;
const collectionStates = ["available", "empty", "error", "unknown"] as const;
const snapshotStates = ["available", "empty", "uncollected", "error"] as const;
const resourceStates = [
  "available",
  "unavailable",
  "temporarilyUnavailable",
  "pendingAuthorization",
  "unknown",
] as const;

type ProductKind = (typeof productKinds)[number];
type ResourceState = (typeof resourceStates)[number];
type ResourceCounts = Record<ResourceState, number>;

export type PluggyConnectionProduct = {
  kind: ProductKind;
  permission: (typeof permissions)[number];
  collection: (typeof collectionStates)[number];
  count: number | null;
  resources: ResourceCounts | null;
};

export type PluggyConnectionItem = {
  id: string;
  institution: string | null;
  status: (typeof itemStatuses)[number];
  providerUpdatedAt: string | null;
  consentExpiresAt: string | null;
  resourcesCollectedAt: string | null;
  resourceSnapshot: (typeof snapshotStates)[number];
  hasResourcesPendingAuthorization: boolean | null;
  products: PluggyConnectionProduct[];
};

const CONSENT_NOTICE_DAYS = 30;
const DAY_MS = 86_400_000;

export function pluggyConsentStatus(consentExpiresAt: string | null, now = new Date()) {
  const expiresAt = new Date(consentExpiresAt ?? "");
  if (!Number.isFinite(expiresAt.getTime())) return { consentState: "unknown" as const, consentDaysRemaining: null };
  if (expiresAt <= now) return { consentState: "expired" as const, consentDaysRemaining: 0 };
  const days = (Date.parse(pluggyToday(expiresAt)) - Date.parse(pluggyToday(now))) / DAY_MS;
  return {
    consentState: days <= CONSENT_NOTICE_DAYS ? ("expiring" as const) : ("active" as const),
    consentDaysRemaining: days,
  };
}

type EndpointResult = PromiseSettledResult<unknown> | undefined;
type ProviderRecord = Record<string, unknown>;

const productDetails = {
  bank: { key: "accounts", permissionCode: "ACCT_001" },
  card: { key: "creditCards", permissionCode: "CC_001" },
  investment: { key: "investments", permissionCode: "INV_001" },
  loan: { key: "loans", permissionCode: "LOAN_001" },
} as const;

function asRecord(value: unknown): ProviderRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as ProviderRecord) : null;
}

function member<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === "string" ? (allowed.find((entry) => entry === value) ?? null) : null;
}

function institutionName(value: unknown) {
  return typeof value === "string"
    ? value
        .replace(/[\p{Cc}\p{Cf}]/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120) || null
    : null;
}

function timestamp(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))
    return null;
  const day = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  const time = Date.parse(value);
  return Number.isFinite(time) &&
    Number.isFinite(day.getTime()) &&
    day.toISOString().slice(0, 10) === value.slice(0, 10)
    ? new Date(time).toISOString()
    : null;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function readRows(result: EndpointResult) {
  const value = result?.status === "fulfilled" ? result.value : null;
  if (!Array.isArray(value)) return null;
  const rows = value.map(asRecord);
  return rows.every((row) => row !== null) ? rows : null;
}

function providerProductRows(result: EndpointResult, itemId: string) {
  const rows = readRows(result);
  return rows?.every(
    ({ id, itemId: owner }) =>
      typeof id === "string" &&
      id.length > 0 &&
      (owner === undefined || (typeof owner === "string" && owner.toLowerCase() === itemId)),
  )
    ? rows
    : null;
}

function resourceKind(value: unknown): ProductKind | null {
  switch (value) {
    case "ACCOUNT":
      return "bank";
    case "CREDIT_CARD_ACCOUNT":
      return "card";
    case "BANK_FIXED_INCOME":
    case "CREDIT_FIXED_INCOME":
    case "VARIABLE_INCOME":
    case "TREASURE_TITLE":
    case "FUND":
      return "investment";
    case "LOAN":
    case "FINANCING":
    case "INVOICE_FINANCING":
    case "UNARRANGED_ACCOUNT_OVERDRAFT":
      return "loan";
    default:
      return null;
  }
}

function resourceState(value: unknown): ResourceState {
  switch (value) {
    case "AVAILABLE":
      return "available";
    case "UNAVAILABLE":
      return "unavailable";
    case "TEMPORARILY_UNAVAILABLE":
      return "temporarilyUnavailable";
    case "PENDING_AUTHORISATION":
      return "pendingAuthorization";
    default:
      return "unknown";
  }
}

function readResourceSnapshot(result: EndpointResult) {
  const rows = readRows(result);
  if (
    !rows ||
    !rows.every(
      ({ resourceId, type, status }) =>
        typeof resourceId === "string" &&
        resourceId &&
        typeof type === "string" &&
        type &&
        typeof status === "string" &&
        status,
    )
  ) {
    return null;
  }
  const unique = new Map<string, { kind: ProductKind | null; state: ResourceState }>();
  for (const { resourceId, type, status } of rows) {
    const key = JSON.stringify([type, resourceId]);
    const state = resourceState(status);
    const previous = unique.get(key);
    unique.set(key, { kind: resourceKind(type), state: previous && previous.state !== state ? "unknown" : state });
  }
  return [...unique.values()];
}

function emptyCounts(): ResourceCounts {
  return { available: 0, unavailable: 0, temporarilyUnavailable: 0, pendingAuthorization: 0, unknown: 0 };
}

function productPermission(
  rows: ResourceCounts | null,
  snapshotCollected: boolean,
  missingPermission: boolean,
): PluggyConnectionProduct["permission"] {
  if (rows?.available) return "granted";
  if (rows?.pendingAuthorization) return "pendingAuthorization";
  if (rows?.temporarilyUnavailable) return "temporarilyUnavailable";
  if (rows?.unavailable) return "unavailable";
  if (rows?.unknown) return "unknown";
  return missingPermission || snapshotCollected ? "notShared" : "unknown";
}

function itemStatus(
  result: EndpointResult,
  item: ProviderRecord | null,
  consentExpiresAt: string | null,
  now: Date,
): PluggyConnectionItem["status"] {
  if (!result) return "unchecked";
  if (result.status === "rejected") return asRecord(result.reason)?.status === 404 ? "unavailable" : "error";
  if (!item || typeof item.status !== "string") return "error";
  const execution = typeof item.executionStatus === "string" ? item.executionStatus : null;
  return pluggySyncIssue({ status: item.status, executionStatus: execution, consentExpiresAt }, now) ?? "ready";
}

export function normalizePluggyConnectionItem({
  id,
  item: itemResult,
  accounts: accountsResult,
  resources: resourcesResult,
  fallbackInstitution,
  now = new Date(),
}: {
  id: string;
  item?: EndpointResult;
  accounts?: EndpointResult;
  resources?: EndpointResult;
  fallbackInstitution?: string | null;
  now?: Date;
}): PluggyConnectionItem {
  const item = itemResult?.status === "fulfilled" ? asRecord(itemResult.value) : null;
  const expectedId = id.toLowerCase();
  const source = typeof item?.id === "string" && item.id.toLowerCase() !== expectedId ? null : item;
  const connectorName = institutionName(asRecord(source?.connector)?.name);
  const fallbackName = institutionName(fallbackInstitution);
  const institution =
    connectorName?.replaceAll(" ", "").toLowerCase() === "meupluggy"
      ? (fallbackName ?? connectorName)
      : (connectorName ?? fallbackName);
  const providerUpdatedAt = timestamp(source?.lastUpdatedAt);
  const consentExpiresAt = timestamp(source?.consentExpiresAt);
  const resourcesCollectedAt = timestamp(source?.resourcesCollectedAt);
  const resources = readResourceSnapshot(resourcesResult);
  const resourceSnapshot =
    resources === null
      ? resourcesResult
        ? "error"
        : "uncollected"
      : resources.length
        ? "available"
        : resourcesCollectedAt
          ? "empty"
          : "uncollected";
  const declaredPending = source?.hasResourcesPendingAuthorization;
  const hasResourcesPendingAuthorization = resources?.some(({ state }) => state === "pendingAuthorization")
    ? true
    : typeof declaredPending === "boolean"
      ? declaredPending
      : resourcesCollectedAt && resources !== null
        ? false
        : null;

  const accounts = providerProductRows(accountsResult, expectedId);
  const productData = {
    bank: { result: accountsResult, rows: accounts?.filter((row) => row.type === "BANK") },
    card: {
      result: accountsResult,
      rows: accounts?.filter((row) => row.type === "CREDIT" && row.subtype === "CREDIT_CARD"),
    },
    investment: { result: undefined, rows: undefined },
    loan: { result: undefined, rows: undefined },
  };
  const statusDetail = asRecord(source?.statusDetail);
  const products = productKinds.map((kind): PluggyConnectionProduct => {
    const { key, permissionCode } = productDetails[kind];
    const details = asRecord(statusDetail?.[key]);
    const warnings = Array.isArray(details?.warnings) ? details.warnings.map((warning) => asRecord(warning)?.code) : [];
    const { result, rows } = productData[kind];
    const count = rows ? new Set(rows.map((row) => row.id)).size : null;
    const counts = resources && (resources.length || resourcesCollectedAt) ? emptyCounts() : null;
    if (counts && resources) {
      for (const row of resources) {
        if (row.kind === kind) counts[row.state]++;
      }
    }
    const permission = productPermission(
      counts,
      Boolean(resources && resourcesCollectedAt),
      warnings.includes(permissionCode),
    );
    const collectionError =
      Boolean(result && count === null) || details?.isUpdated === false || warnings.includes("004");
    const collection = collectionError ? "error" : count === null ? "unknown" : count ? "available" : "empty";
    return { kind, permission, collection, count, resources: counts };
  });

  const status = itemStatus(itemResult, source, consentExpiresAt, now);
  const diagnosticsFailed = resourceSnapshot === "error" || products.some(({ collection }) => collection === "error");

  return {
    id: expectedId,
    institution,
    status: status === "ready" && diagnosticsFailed ? "partial" : status,
    providerUpdatedAt,
    consentExpiresAt,
    resourcesCollectedAt,
    resourceSnapshot,
    hasResourcesPendingAuthorization,
    products,
  };
}

function readResourceCounts(value: unknown) {
  const row = asRecord(value);
  if (!row) return null;
  const counts = emptyCounts();
  for (const state of resourceStates) {
    const count = row[state];
    if (!isCount(count)) return null;
    counts[state] = count;
  }
  return counts;
}

export function readPluggyConnectionItem(value: unknown): PluggyConnectionItem | null {
  const row = asRecord(value);
  const id = typeof row?.id === "string" && UUID_PATTERN.test(row.id) ? row.id.toLowerCase() : null;
  const status = member(row?.status, itemStatuses);
  const resourceSnapshot = member(row?.resourceSnapshot, snapshotStates);
  if (
    !row ||
    !id ||
    !status ||
    !resourceSnapshot ||
    !Array.isArray(row.products) ||
    row.products.length !== productKinds.length
  )
    return null;

  const products = new Map<ProductKind, PluggyConnectionProduct>();
  for (const entry of row.products) {
    const product = asRecord(entry);
    const kind = member(product?.kind, productKinds);
    const permission = member(product?.permission, permissions);
    const collection = member(product?.collection, collectionStates);
    if (!kind || !permission || !collection || !product || products.has(kind)) return null;
    const count = product.count;
    if (count !== null && !isCount(count)) return null;
    const resources = readResourceCounts(product.resources);
    if (product.resources !== null && !resources) return null;
    products.set(kind, { kind, permission, collection, count, resources });
  }

  return {
    id,
    institution: institutionName(row.institution),
    status,
    providerUpdatedAt: timestamp(row.providerUpdatedAt),
    consentExpiresAt: timestamp(row.consentExpiresAt),
    resourcesCollectedAt: timestamp(row.resourcesCollectedAt),
    resourceSnapshot,
    hasResourcesPendingAuthorization:
      typeof row.hasResourcesPendingAuthorization === "boolean" ? row.hasResourcesPendingAuthorization : null,
    products: productKinds.map((kind) => products.get(kind)!),
  };
}
