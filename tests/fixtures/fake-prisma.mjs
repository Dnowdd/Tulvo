import { fileURLToPath } from "node:url";
import { build } from "esbuild";

export const decimal = (value) => ({ toNumber: () => Number(value), valueOf: () => Number(value) });

const plain = (value) => (value && typeof value.toNumber === "function" ? value.toNumber() : value);
const comparable = (value) => (value instanceof Date ? value.getTime() : plain(value));

function matchScalar(value, condition) {
  if (condition === null) return value === null || value === undefined;
  if (condition instanceof Date) return comparable(value) === condition.getTime();
  if (typeof condition !== "object") return plain(value) === condition;
  const v = comparable(value);
  for (const [op, raw] of Object.entries(condition)) {
    const c = comparable(raw);
    const text = typeof value === "string" ? (condition.mode === "insensitive" ? value.toLowerCase() : value) : "";
    const needle = typeof raw === "string" ? (condition.mode === "insensitive" ? raw.toLowerCase() : raw) : raw;
    if (op === "mode") continue;
    if (op === "equals" && (condition.mode === "insensitive" ? text !== needle : v !== c)) return false;
    if (op === "contains" && !text.includes(needle)) return false;
    if (op === "startsWith" && !text.startsWith(needle)) return false;
    if (op === "in" && !raw.map(comparable).includes(v)) return false;
    if (op === "notIn" && raw.map(comparable).includes(v)) return false;
    if (op === "not" && matchScalar(value, raw)) return false;
    if (op === "gt" && !(v > c)) return false;
    if (op === "gte" && !(v >= c)) return false;
    if (op === "lt" && !(v < c)) return false;
    if (op === "lte" && !(v <= c)) return false;
  }
  return true;
}

export function matches(row, where) {
  if (!where) return true;
  for (const [key, condition] of Object.entries(where)) {
    if (condition === undefined) continue;
    if (key === "AND") {
      if (!condition.every((part) => matches(row, part))) return false;
    } else if (key === "OR") {
      if (!condition.some((part) => matches(row, part))) return false;
    } else if (key === "NOT") {
      if ((Array.isArray(condition) ? condition : [condition]).some((part) => matches(row, part))) return false;
    } else if (condition && typeof condition === "object" && "is" in condition) {
      if (condition.is === null ? row[key] != null : !row[key] || !matches(row[key], condition.is)) return false;
    } else if (condition && typeof condition === "object" && "some" in condition) {
      if (!(row[key] ?? []).some((item) => matches(item, condition.some))) return false;
    } else if (condition && typeof condition === "object" && "none" in condition) {
      if ((row[key] ?? []).some((item) => matches(item, condition.none))) return false;
    } else if (
      condition &&
      typeof condition === "object" &&
      !(condition instanceof Date) &&
      row[key] &&
      typeof row[key] === "object" &&
      !(row[key] instanceof Date) &&
      typeof row[key].toNumber !== "function" &&
      !Array.isArray(row[key])
    ) {
      if (!matches(row[key], condition)) return false;
    } else if (!matchScalar(row[key], condition)) return false;
  }
  return true;
}

function order(rows, orderBy) {
  const rules = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []).flatMap((rule) => Object.entries(rule));
  return [...rows].sort((a, b) => {
    for (const [field, dir] of rules) {
      const direction = typeof dir === "string" ? dir : dir.sort;
      const x = comparable(a[field]);
      const y = comparable(b[field]);
      if (x === y) continue;
      const result = x == null ? -1 : y == null ? 1 : x < y ? -1 : 1;
      return direction === "desc" ? -result : result;
    }
    return 0;
  });
}

function project(row, select) {
  if (!select) return row;
  const out = { ...row };
  for (const [key, spec] of Object.entries(select)) {
    if (Array.isArray(row[key]) && spec && typeof spec === "object") {
      let items = row[key].filter((item) => matches(item, spec.where));
      items = order(items, spec.orderBy);
      if (spec.take) items = items.slice(0, spec.take);
      out[key] = items;
    }
  }
  return out;
}

export function createFakeDb(tables) {
  const calls = [];
  const scoped = (model, where) => {
    calls.push({ model, where });
    const rows = tables[model] ?? [];
    return rows.filter((row) => matches(row, where && flattenUnique(where)));
  };
  const model = (name) => ({
    findMany: async ({ where, orderBy, take, select, include } = {}) => {
      let rows = order(scoped(name, where), orderBy);
      if (take) rows = rows.slice(0, take);
      return rows.map((row) => project(row, select ?? include));
    },
    findFirst: async ({ where, select } = {}) => {
      const [row] = scoped(name, where);
      return row ? project(row, select) : null;
    },
    findUnique: async ({ where, select } = {}) => {
      const [row] = scoped(name, where);
      return row ? project(row, select) : null;
    },
    findUniqueOrThrow: async ({ where } = {}) => {
      const [row] = scoped(name, where);
      if (!row) throw new Error(`${name} not found`);
      return row;
    },
    count: async ({ where } = {}) => scoped(name, where).length,
    aggregate: async ({ where, _sum, _max } = {}) => {
      const rows = scoped(name, where);
      const sum = {};
      for (const field of Object.keys(_sum ?? {})) {
        sum[field] = rows.length ? decimal(rows.reduce((total, row) => total + plain(row[field]), 0)) : null;
      }
      const max = {};
      for (const field of Object.keys(_max ?? {})) {
        max[field] = rows.reduce(
          (best, row) => (best == null || comparable(row[field]) > comparable(best) ? row[field] : best),
          null,
        );
      }
      return { _sum: sum, _max: max, _count: rows.length };
    },
    groupBy: async ({ by, where, _sum } = {}) => {
      const groups = new Map();
      for (const row of scoped(name, where)) {
        const key = JSON.stringify(by.map((field) => comparable(row[field])));
        const group = groups.get(key) ?? { rows: [], first: row };
        group.rows.push(row);
        groups.set(key, group);
      }
      return [...groups.values()].map(({ rows, first }) => {
        const out = Object.fromEntries(by.map((field) => [field, first[field]]));
        out._sum = Object.fromEntries(
          Object.keys(_sum ?? {}).map((field) => [field, decimal(rows.reduce((t, r) => t + plain(r[field]), 0))]),
        );
        out._count = rows.length;
        return out;
      });
    },
    updateMany: async ({ where, data } = {}) => {
      const rows = scoped(name, where);
      calls.push({ model: name, where, write: "updateMany", data });
      for (const row of rows) Object.assign(row, data, { updatedAt: new Date() });
      return { count: rows.length };
    },
    upsert: async (args) => {
      calls.push({ model: name, where: args.where, write: "upsert" });
      const rows = (tables[name] ??= []);
      const found = rows.find((row) => matches(row, flattenUnique(args.where)));
      if (found) Object.assign(found, args.update, { updatedAt: new Date() });
      else
        rows.push({ id: `${name}-${rows.length + 1}`, ...args.create, createdAt: new Date(), updatedAt: new Date() });
      return found ?? rows.at(-1);
    },
  });
  const db = new Proxy(
    {},
    {
      get: (_, key) => (key === "$transaction" ? (work) => work(db) : typeof key === "string" ? model(key) : undefined),
    },
  );
  return { db, calls, tables };
}

function flattenUnique(where) {
  const out = {};
  for (const [key, value] of Object.entries(where)) {
    if (value && typeof value === "object" && !(value instanceof Date) && key.includes("_")) Object.assign(out, value);
    else out[key] = value;
  }
  return out;
}

export async function loadWithStubs(entry, stubs) {
  const all = {
    "server-only": "export {};",
    "@/lib/prisma": "export const prisma = new Proxy({}, { get: (_, key) => globalThis.fakeDb.db[key] });",
    ...stubs,
  };
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
    bundle: true,
    platform: "node",
    write: false,
    format: "esm",
    logLevel: "silent",
    plugins: [
      {
        name: "stubs",
        setup(builder) {
          builder.onResolve({ filter: /.*/ }, ({ path }) =>
            Object.hasOwn(all, path) ? { path, namespace: "stub" } : null,
          );
          builder.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: all[path] }));
        },
      },
    ],
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);
}
