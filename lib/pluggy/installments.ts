import type { PluggyInvoiceEvidence, PluggyInvoiceLine } from "./invoice-evidence";
import { pluggyToday } from "./statement";
import { normalizeCardDescription } from "./sync-review";

type Installment = NonNullable<PluggyInvoiceLine["installment"]>;
type Confidence = "purchaseDate" | "billingPattern" | "ambiguous" | "isolated";
type Observed = { number: number; amountCents: number; billId: string; dueDay: string };
type Unbilled = { number: number; amountCents: number; day: string };
type Projected = { number: number; amountCents: number; dueMonth: string };

export type PluggyInstallmentGroup = {
  id: string;
  description: string;
  purchaseDay: string | null;
  total: number;
  confidence: Confidence;
  observed: Observed[];
  unbilled: Unbilled[];
  projected: Projected[];
};

export type PluggyInstallments = {
  status: "unavailable" | "partial" | "complete";
  groups: PluggyInstallmentGroup[];
};

type Row = {
  description: string;
  purchaseDay: string | null;
  number: number;
  total: number;
  amountCents: number;
  productKey: string;
  familyKey: string;
};

type BillRow = Row & { billId: string; dueDay: string; firstMonth: number };
type UnbilledRow = Row & { day: string };
type Group = Omit<PluggyInstallmentGroup, "id" | "projected"> & {
  productKey: string;
  familyKey: string;
  firstMonth: number | null;
  mayProject: boolean;
};

function monthNumber(day: string) {
  const [year, month] = day.split("-").map(Number);
  return year * 12 + month - 1;
}

function monthLabel(month: number) {
  return `${String(Math.floor(month / 12)).padStart(4, "0")}-${String((month % 12) + 1).padStart(2, "0")}`;
}

function rowDetails({
  description,
  amountCents,
  installment,
  kind,
}: {
  description: string;
  amountCents: number | null;
  installment?: Installment;
  kind: PluggyInvoiceLine["kind"];
}): Row | null {
  if (!installment || kind !== "purchase" || amountCents === null || amountCents <= 0) return null;
  const { number, total, purchaseDay } = installment;
  const counter = new RegExp(`\\s+(?:parc(?:ela)?\\.?\\s*)?0*${number}\\s*/\\s*0*${total}$`, "iu");
  const merchant = description.replace(counter, "").trim() || description;
  const normalized = normalizeCardDescription(merchant);
  const familyKey = JSON.stringify([normalized, total]);
  const productKey = JSON.stringify([familyKey, amountCents]);
  return { description: merchant, purchaseDay, number, total, amountCents, productKey, familyKey };
}

function append<Key, Value>(map: Map<Key, Value[]>, key: Key, value: Value) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function groupFrom(rows: BillRow[], purchaseDay: string | null, confidence: Confidence): Group {
  const ordered = [...rows].sort((left, right) => left.number - right.number);
  const [first] = ordered;
  return {
    description: first.description,
    purchaseDay,
    total: first.total,
    confidence,
    observed: ordered.map(({ number, amountCents, billId, dueDay }) => ({ number, amountCents, billId, dueDay })),
    unbilled: [],
    productKey: first.productKey,
    familyKey: first.familyKey,
    firstMonth: first.firstMonth,
    mayProject: confidence === "purchaseDate" || confidence === "billingPattern",
  };
}

function makeBillGroups(rows: BillRow[]) {
  const byPurchaseDay = new Map<string, BillRow[]>();
  const unknown: BillRow[] = [];
  for (const row of rows) {
    if (row.purchaseDay) append(byPurchaseDay, row.purchaseDay, row);
    else unknown.push(row);
  }

  const groups: Group[] = [];
  function add(cluster: BillRow[], purchaseDay: string | null, confidence: Confidence) {
    const positions = new Set(cluster.map(({ number }) => number));
    const amounts = cluster.map(({ amountCents }) => amountCents);
    const inconsistentAmount = Math.max(...amounts) - Math.min(...amounts) > 1;
    const ambiguous = confidence === "ambiguous" || positions.size !== cluster.length || inconsistentAmount;
    if (ambiguous) groups.push(...cluster.map((row) => groupFrom([row], row.purchaseDay, "ambiguous")));
    else if (cluster.length) groups.push(groupFrom(cluster, purchaseDay, confidence));
  }

  const sameAmount = new Set(rows.map(({ amountCents }) => amountCents)).size === 1;
  if (byPurchaseDay.size === 1 && (!unknown.length || sameAmount)) {
    const [[day, dated]] = byPurchaseDay;
    add([...dated, ...unknown], day, unknown.length ? "billingPattern" : "purchaseDate");
  } else {
    for (const [day, dated] of byPurchaseDay) add(dated, day, "purchaseDate");
    if (byPurchaseDay.size) {
      for (const group of groups) {
        if (
          unknown.some((row) => group.observed.some(({ amountCents }) => Math.abs(amountCents - row.amountCents) <= 1))
        )
          group.mayProject = false;
      }
      add(unknown, null, "ambiguous");
    } else {
      const byAmount = new Map<number, BillRow[]>();
      for (const row of unknown) append(byAmount, row.amountCents, row);
      for (const [amount, entries] of byAmount) {
        const rounded = byAmount.has(amount - 1) || byAmount.has(amount + 1);
        add(entries, null, rounded ? "ambiguous" : entries.length > 1 ? "billingPattern" : "isolated");
      }
    }
  }
  return groups;
}

function addUnbilled(groups: Group[], rows: UnbilledRow[]) {
  const groupsByFamily = new Map<string, Group[]>();
  for (const group of groups) append(groupsByFamily, group.familyKey, group);
  const byPurchase = new Map<string, UnbilledRow[]>();
  for (const row of rows) {
    const key = row.purchaseDay ? JSON.stringify([row.familyKey, row.purchaseDay]) : row.productKey;
    append(byPurchase, key, row);
  }
  const unattached: Group[] = [];
  for (const rows of byPurchase.values()) {
    const [first] = rows;
    const related = (groupsByFamily.get(first.familyKey) ?? []).filter((group) => {
      const sameDate = Boolean(first.purchaseDay && group.purchaseDay === first.purchaseDay);
      const closeAmount = rows.every((row) =>
        group.observed.some(({ amountCents }) => Math.abs(amountCents - row.amountCents) <= 1),
      );
      return (
        (rows.every(({ productKey }) => group.productKey === productKey) || (sameDate && closeAmount)) &&
        (!first.purchaseDay || !group.purchaseDay || sameDate)
      );
    });
    const candidates = related.filter(
      ({ purchaseDay, mayProject }) => first.purchaseDay && purchaseDay === first.purchaseDay && mayProject,
    );
    const observedNumbers = new Set(candidates[0]?.observed.map(({ number }) => number));
    const distinct = new Set(rows.map(({ number }) => number)).size === rows.length;
    const unbilled = rows.map(({ number, amountCents, day }) => ({ number, amountCents, day }));
    if (
      related.length === 1 &&
      candidates.length === 1 &&
      distinct &&
      rows.every(({ number }) => !observedNumbers.has(number))
    ) {
      candidates[0].unbilled = unbilled;
      continue;
    }

    for (const group of related) group.mayProject = false;
    for (const row of rows) {
      unattached.push({
        description: row.description,
        purchaseDay: row.purchaseDay,
        total: row.total,
        confidence: related.length || !distinct ? "ambiguous" : "isolated",
        observed: [],
        unbilled: [{ number: row.number, amountCents: row.amountCents, day: row.day }],
        productKey: row.productKey,
        familyKey: row.familyKey,
        firstMonth: null,
        mayProject: false,
      });
    }
  }
  groups.push(...unattached);
}

function projection(group: Group, today: string): Projected[] {
  const latest = group.observed.at(-1);
  if (!latest || group.firstMonth === null || !group.mayProject) return [];
  const recorded = new Set(group.unbilled.map(({ number }) => number));
  const currentMonth = monthNumber(today);
  const rows: Projected[] = [];
  for (let number = latest.number + 1; number <= group.total; number++) {
    const month = group.firstMonth + number - 1;
    if (month >= currentMonth && !recorded.has(number)) {
      rows.push({ number, amountCents: latest.amountCents, dueMonth: monthLabel(month) });
    }
  }
  return rows;
}

export function buildPluggyInstallments(evidence: PluggyInvoiceEvidence | null, now = new Date()): PluggyInstallments {
  if (!evidence || evidence.unbilledInstallments === undefined) return { status: "unavailable", groups: [] };

  const bills = new Map(evidence.bills.map(({ id, dueDate }) => [id, dueDate]));
  const groupsByCycle = new Map<string, BillRow[]>();
  for (const line of evidence.rows) {
    const row = rowDetails(line);
    const dueDay = bills.get(line.billId);
    if (!row || !dueDay) continue;
    const firstMonth = monthNumber(dueDay) - row.number + 1;
    append(groupsByCycle, JSON.stringify([row.familyKey, firstMonth]), {
      ...row,
      billId: line.billId,
      dueDay,
      firstMonth,
    });
  }

  const groups = Array.from(groupsByCycle.values()).flatMap(makeBillGroups);
  const datedGroups = new Map<string, Group[]>();
  for (const group of groups) {
    if (group.purchaseDay) append(datedGroups, JSON.stringify([group.familyKey, group.purchaseDay]), group);
  }
  for (const dated of datedGroups.values()) {
    if (dated.length <= 1) continue;
    for (const group of dated) {
      group.confidence = "ambiguous";
      group.mayProject = false;
    }
  }
  addUnbilled(
    groups,
    evidence.unbilledInstallments.flatMap((line) => {
      const row = rowDetails(line);
      return row ? [{ ...row, day: line.date }] : [];
    }),
  );
  const today = pluggyToday(now);
  return {
    status: evidence.complete ? "complete" : "partial",
    groups: groups.map((group, index) => ({
      id: `installments-${index + 1}`,
      description: group.description,
      purchaseDay: group.purchaseDay,
      total: group.total,
      confidence: group.confidence,
      observed: group.observed,
      unbilled: group.unbilled,
      projected: evidence.complete ? projection(group, today) : [],
    })),
  };
}
