export const REMINDER_KINDS = ["bills", "budgets", "goals"] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

export type ReminderChannel = "EMAIL" | "PUSH";

export interface ReminderItem {
  key: string;
  kind: ReminderKind;
  title: string;
  sub: string;
  href: string;
}

export interface ReminderPreferences {
  emailEnabled: boolean;
  pushEnabled: boolean;
  kindBills: boolean;
  kindBudgets: boolean;
  kindGoals: boolean;
  digestHour: number;
  locale: string;
}

export const DEFAULT_PREFERENCES: ReminderPreferences = {
  emailEnabled: true,
  pushEnabled: false,
  kindBills: true,
  kindBudgets: false,
  kindGoals: false,
  digestHour: 8,
  locale: "pt-BR",
};

export const DIGEST_WINDOW_HOURS = 3;
export const REMINDER_TIME_ZONE = "America/Sao_Paulo";

export function reminderKey(id: string, period?: string | null) {
  return period ? `${id}:${period}` : id;
}

const KIND_BY_PREFIX: [string, ReminderKind][] = [
  ["budget-", "budgets"],
  ["goal-", "goals"],
  ["cofrinho-", "goals"],
];

export const KIND_PREFERENCE_FIELD = {
  bills: "kindBills",
  budgets: "kindBudgets",
  goals: "kindGoals",
} as const satisfies Record<ReminderKind, keyof ReminderPreferences>;

export function kindOfNotification(id: string): ReminderKind {
  return KIND_BY_PREFIX.find(([prefix]) => id.startsWith(prefix))?.[1] ?? "bills";
}

export function withDefaults(row: Partial<ReminderPreferences> | null | undefined): ReminderPreferences {
  return { ...DEFAULT_PREFERENCES, ...(row ?? {}) };
}

export function enabledKinds(prefs: ReminderPreferences): ReminderKind[] {
  const flags: Record<ReminderKind, boolean> = {
    bills: prefs.kindBills,
    budgets: prefs.kindBudgets,
    goals: prefs.kindGoals,
  };
  return REMINDER_KINDS.filter((kind) => flags[kind]);
}

export function filterByPreferences<T extends { kind: ReminderKind }>(items: T[], prefs: ReminderPreferences): T[] {
  const kinds = new Set(enabledKinds(prefs));
  return items.filter((item) => kinds.has(item.kind));
}

export function filterUnsent<T extends { key: string }>(items: T[], sentKeys: Iterable<string>): T[] {
  const sent = new Set(sentKeys);
  const seen = new Set<string>();
  return items.filter((item) => {
    if (sent.has(item.key) || seen.has(item.key)) return false;
    seen.add(item.key);
    return true;
  });
}

export function groupDigest<T extends { kind: ReminderKind }>(items: T[]): { kind: ReminderKind; items: T[] }[] {
  return REMINDER_KINDS.map((kind) => ({ kind, items: items.filter((item) => item.kind === kind) })).filter(
    (group) => group.items.length > 0,
  );
}

export function localHour(now: Date, timeZone = REMINDER_TIME_ZONE) {
  const hour = new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(now);
  return Number(hour);
}

export function inDigestWindow(now: Date, digestHour: number, windowHours = DIGEST_WINDOW_HOURS) {
  const elapsed = (localHour(now) - digestHour + 24) % 24;
  return elapsed < windowHours;
}

export function channelsFor(prefs: ReminderPreferences, options: { hasPushDevice: boolean; canEmail: boolean }) {
  const channels: ReminderChannel[] = [];
  if (prefs.emailEnabled && options.canEmail) channels.push("EMAIL");
  if (prefs.pushEnabled && options.hasPushDevice) channels.push("PUSH");
  return channels;
}
