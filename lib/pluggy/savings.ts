export type PluggySavingsEntry = {
  id: string;
  name: string | null;
  sourceName: string | null;
  balance: number;
  kind: "goal" | "reserve" | "fixedIncome";
};

export type PluggySavingsSection = {
  fetchedAt: string;
  entries: PluggySavingsEntry[];
};

export type PluggySavingsItem = {
  itemId: string;
  checkedAt: string;
  reserves: PluggySavingsSection | null;
  investments: PluggySavingsSection | null;
};

export type PluggySavingsSnapshot = {
  clientId: string;
  items: PluggySavingsItem[];
};

type PluggySavingsLink = {
  itemId: string;
  investmentId: string;
  investmentName: string | null;
  cofrinhoId: string;
  cofrinho: { name: string };
};

export type PluggySavingsLinkView = {
  investmentId: string;
  investmentName: string | null;
  cofrinhoId: string;
  cofrinhoName: string;
  balance: number | null;
};

export type PluggySavingsPageData = {
  data: PluggySavingsView;
  linkableInvestments: string[];
  links: PluggySavingsLinkView[];
};

type SavingsSourceStatus = "notChecked" | "reported" | "empty" | "failed" | "partiallyFailed";

export type PluggySavingsView =
  | { configured: false }
  | {
      configured: true;
      checkedAt: string | null;
      incomplete: boolean;
      sourceStatus: Record<"reserves" | "investments", SavingsSourceStatus>;
      reserves: PluggySavingsEntry[];
      investments: PluggySavingsEntry[];
    };

export function isSavingsRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function name(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 120) || null : null;
}

function validAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(Math.round(value * 100)) && value >= 0;
}

function isGoal(label: string | null) {
  const normalized = label?.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return Boolean(normalized && /\b(caixinha(s)?|cofrinho(s)?|piggy bank(s)?|savings box(es)?)\b/.test(normalized));
}

function recordDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function readSection(value: unknown) {
  if (!isSavingsRecord(value) || !recordDate(value.fetchedAt) || !Array.isArray(value.entries)) return null;
  const entries: PluggySavingsEntry[] = [];
  for (const entry of value.entries) {
    if (
      !isSavingsRecord(entry) ||
      typeof entry.id !== "string" ||
      !validAmount(entry.balance) ||
      (entry.kind !== "goal" && entry.kind !== "reserve" && entry.kind !== "fixedIncome")
    )
      continue;
    entries.push({
      id: entry.id,
      name: name(entry.name),
      sourceName: name(entry.sourceName),
      balance: entry.balance,
      kind: entry.kind,
    });
  }
  return { fetchedAt: value.fetchedAt, entries };
}

export function readSavingsItems(snapshot: unknown, clientId: string, itemIds: string[]): PluggySavingsItem[] {
  if (!isSavingsRecord(snapshot) || snapshot.clientId !== clientId || !Array.isArray(snapshot.items)) return [];
  const allowed = new Set(itemIds);
  return snapshot.items.flatMap((item) => {
    if (
      !isSavingsRecord(item) ||
      typeof item.itemId !== "string" ||
      !recordDate(item.checkedAt) ||
      !allowed.delete(item.itemId)
    )
      return [];
    return [
      {
        itemId: item.itemId,
        checkedAt: item.checkedAt,
        reserves: readSection(item.reserves),
        investments: readSection(item.investments),
      },
    ];
  });
}

export function currentSavingsInvestments(item: PluggySavingsItem): PluggySavingsEntry[] {
  if (!item.investments || Date.parse(item.investments.fetchedAt) < Date.parse(item.checkedAt)) return [];
  return item.investments.entries.filter((entry) => entry.kind !== "reserve" && entry.id.startsWith(`${item.itemId}:`));
}

export function createSavingsLinksView(
  items: PluggySavingsItem[],
  itemIds: string[],
  links: PluggySavingsLink[],
): Pick<PluggySavingsPageData, "linkableInvestments" | "links"> {
  const allowedItems = new Set(itemIds);
  const investments = new Map(
    items
      .filter(({ itemId }) => allowedItems.has(itemId))
      .flatMap(currentSavingsInvestments)
      .map((entry) => [entry.id, entry]),
  );
  return {
    linkableInvestments: [...investments.keys()],
    links: links
      .filter(({ itemId, investmentId }) => allowedItems.has(itemId) && investmentId.startsWith(`${itemId}:`))
      .map(({ investmentId, investmentName, cofrinhoId, cofrinho }) => ({
        investmentId,
        investmentName: investments.get(investmentId)?.name ?? investmentName,
        cofrinhoId,
        cofrinhoName: cofrinho.name,
        balance: investments.get(investmentId)?.balance ?? null,
      })),
  };
}

export function createSavingsView(settings: {
  savingsSnapshot: unknown;
  savingsCheckedAt: Date | null;
  clientId: string;
  itemIds: string[];
}): PluggySavingsView {
  const items = readSavingsItems(settings.savingsSnapshot, settings.clientId, settings.itemIds);
  const checkedAt = settings.savingsCheckedAt?.toISOString() ?? null;
  const sourceStatus = (source: "reserves" | "investments"): SavingsSourceStatus => {
    if (!items.length) return "notChecked";
    const successful = items.filter((item) => {
      const section = item[source];
      return section && Date.parse(section.fetchedAt) >= Date.parse(item.checkedAt);
    });
    if (!successful.length) return "failed";
    if (successful.length < items.length) return "partiallyFailed";
    return successful.some((item) => item[source]?.entries.length) ? "reported" : "empty";
  };
  const reservesStatus = sourceStatus("reserves");
  const investmentsStatus = sourceStatus("investments");
  return {
    configured: true,
    checkedAt,
    incomplete: [reservesStatus, investmentsStatus].some(
      (status) => status === "failed" || status === "partiallyFailed",
    ),
    sourceStatus: { reserves: reservesStatus, investments: investmentsStatus },
    reserves: items.flatMap((item) => item.reserves?.entries ?? []),
    investments: items.flatMap((item) => item.investments?.entries ?? []),
  };
}

export function readReservedEntries(account: Record<string, unknown>, itemId: string): PluggySavingsEntry[] {
  if (!isSavingsRecord(account.bankData) || !Array.isArray(account.bankData.reservedBalances)) return [];
  const accountName =
    (name(account.marketingName) ?? name(account.name))?.replace(/\b\d(?:[\s.-]*\d){4,}\b/g, "••••") ?? null;
  const accountId = name(account.id);
  if (!accountId) return [];

  return account.bankData.reservedBalances.flatMap((reservation, index) => {
    if (!isSavingsRecord(reservation) || !Array.isArray(reservation.availableAmounts)) return [];
    const balances = reservation.availableAmounts.flatMap((value) => {
      if (!isSavingsRecord(value) || !validAmount(value.amount)) return [];
      const currency = value.currencyCode ?? value.currency ?? account.currencyCode;
      return currency === "BRL" ? [Math.round(value.amount * 100)] : [];
    });
    const cents = balances.reduce((sum, balance) => sum + balance, 0);
    if (!balances.length || !Number.isSafeInteger(cents)) return [];
    const label = name(reservation.name);
    return [
      {
        id: `${itemId}:${accountId}:${index}`,
        name: label,
        sourceName: accountName,
        balance: cents / 100,
        kind: isGoal(label) ? "goal" : "reserve",
      },
    ];
  });
}

export function readSavingsInvestment(value: unknown, itemId: string): PluggySavingsEntry | null {
  if (
    !isSavingsRecord(value) ||
    name(value.itemId)?.toLowerCase() !== itemId.toLowerCase() ||
    value.currencyCode !== "BRL" ||
    value.status === "TOTAL_WITHDRAWAL" ||
    !validAmount(value.balance)
  )
    return null;

  const id = name(value.id);
  const label = name(value.name);
  const goal = isGoal(label);
  const fixedIncome = value.type === "FIXED_INCOME" && (value.subtype === "CDB" || value.subtype === "RDB");
  if (!id || (!goal && !fixedIncome)) return null;

  return {
    id: `${itemId}:${id}`,
    name: label ?? name(value.subtype),
    sourceName: name(value.issuer),
    balance: value.balance,
    kind: goal ? "goal" : "fixedIncome",
  };
}
