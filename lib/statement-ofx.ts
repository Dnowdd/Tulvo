import type { CsvIssue, CsvIssueCode, CsvRow } from "./statement-csv";

export type OfxErrorCode =
  "invalidText" | "notOfx" | "malformed" | "noStatement" | "creditCard" | "multipleAccounts" | "statementError";

export class OfxError extends Error {
  code: OfxErrorCode;

  constructor(code: OfxErrorCode) {
    super(code);
    this.code = code;
  }
}

export interface OfxStatement {
  rows: CsvRow[];
  issues: CsvIssue[];
  closingBalanceCents: number | null;
  account: { bankId: string | null; accountId: string | null; currency: string | null };
}

interface OfxNode {
  name: string;
  offset: number;
  value?: string;
  children: OfxNode[];
}

const debitTypes = new Set(["DEBIT"]);

function headText(bytes: Uint8Array, size = 4096) {
  return new TextDecoder("windows-1252").decode(bytes.subarray(0, size)).replace(/^﻿/, "");
}

export function isOfxStatement(bytes: Uint8Array): boolean {
  const head = headText(bytes);
  return (
    /^\s*OFXHEADER\s*:/i.test(head) ||
    /<\?OFX[\s?]/i.test(head) ||
    /^\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<OFX>/i.test(head)
  );
}

function declaredEncoding(head: string): "utf-8" | "windows-1252" | null {
  const xml = /<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i.exec(head)?.[1];
  if (xml) return /utf-?8/i.test(xml) ? "utf-8" : /1252|8859-1|latin-?1/i.test(xml) ? "windows-1252" : null;
  const encoding = /^\s*ENCODING\s*:\s*(\S+)/im.exec(head)?.[1] ?? "";
  const charset = /^\s*CHARSET\s*:\s*(\S+)/im.exec(head)?.[1] ?? "";
  if (/utf-?8|unicode/i.test(encoding) || /utf-?8/i.test(charset)) return "utf-8";
  if (/1252|8859-?1|latin/i.test(charset)) return "windows-1252";
  return null;
}

function hasMultibyteUtf8(bytes: Uint8Array) {
  for (let index = 0; index < bytes.length - 1; index++) {
    if (bytes[index] >= 0xc2 && bytes[index] <= 0xf4 && (bytes[index + 1] & 0xc0) === 0x80) return true;
  }
  return false;
}

function decodeOfx(bytes: Uint8Array): string {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    throw new OfxError("invalidText");
  }
  const declared = declaredEncoding(headText(bytes));
  let strict: string | null = null;
  try {
    strict = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    strict = null;
  }
  const text =
    strict !== null && (declared !== "windows-1252" || hasMultibyteUtf8(bytes))
      ? strict
      : new TextDecoder("windows-1252").decode(bytes);
  if (text.includes("\0")) throw new OfxError("invalidText");
  return text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
}

function decodeEntities(value: string) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal: string) => String.fromCodePoint(Number(decimal)))
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&");
}

function blank(text: string) {
  return text.replace(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->/g, (match) => " ".repeat(match.length));
}

function parseTree(text: string): OfxNode {
  const body = blank(text);
  const start = body.search(/<OFX>/i);
  if (start < 0) throw new OfxError("notOfx");
  const root: OfxNode = { name: "#root", offset: start, children: [] };
  const stack: OfxNode[] = [root];
  let lastLeaf: string | null = null;
  const tag = /<(\/?)([A-Za-z][A-Za-z0-9_.]*)\s*(\/?)>([^<]*)/g;
  tag.lastIndex = start;
  let match: RegExpExecArray | null;
  let consumed = start;
  while ((match = tag.exec(body))) {
    if (body.slice(consumed, match.index).includes("<")) throw new OfxError("malformed");
    consumed = tag.lastIndex;
    const [, closing, rawName, selfClosing, rawText] = match;
    const name = rawName.toUpperCase();
    const text = rawText.trim();
    const parent = stack[stack.length - 1];
    if (closing) {
      if (lastLeaf === name && parent.name !== name) {
        lastLeaf = null;
        continue;
      }
      lastLeaf = null;
      const position = stack.findLastIndex((node) => node.name === name);
      if (position < 1) throw new OfxError("malformed");
      stack.length = position;
      if (text) throw new OfxError("malformed");
      if (stack.length === 1 && name === "OFX") break;
      continue;
    }
    if (stack.length === 1 && name !== "OFX") throw new OfxError("malformed");
    if (selfClosing) {
      parent.children.push({ name, offset: match.index, value: "", children: [] });
      lastLeaf = null;
    } else if (text) {
      parent.children.push({ name, offset: match.index, value: decodeEntities(text), children: [] });
      lastLeaf = name;
    } else {
      if (stack.some((node) => node.name === name)) throw new OfxError("malformed");
      const node: OfxNode = { name, offset: match.index, children: [] };
      parent.children.push(node);
      stack.push(node);
      lastLeaf = null;
    }
  }
  if (stack.length > 1 || !root.children.length) throw new OfxError("malformed");
  return root.children[0];
}

function child(node: OfxNode | undefined, name: string) {
  return node?.children.find((item) => item.name === name);
}

function leaf(node: OfxNode | undefined, ...path: string[]) {
  let current = node;
  for (const name of path) current = child(current, name);
  return current?.value?.trim() || null;
}

function findAll(node: OfxNode, name: string, found: OfxNode[] = []) {
  for (const item of node.children) {
    if (item.name === name) found.push(item);
    else findAll(item, name, found);
  }
  return found;
}

function parseOfxDate(value: string | null) {
  const matching = value && /^(\d{4})(\d{2})(\d{2})/.exec(value);
  if (!matching) return null;
  const iso = `${matching[1]}-${matching[2]}-${matching[3]}`;
  const parsed = new Date(`${iso}T00:00:00.000Z`);
  return matching[1] !== "0000" && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso
    ? iso
    : null;
}

export function parseOfxAmount(value: string | null): number | null {
  if (!value) return null;
  let number = value.replace(/\s/g, "").replace(/−/g, "-");
  let sign = 1;
  if (/^[+-]/.test(number)) {
    sign = number[0] === "-" ? -1 : 1;
    number = number.slice(1);
  }
  const lastPoint = number.lastIndexOf(".");
  const lastComma = number.lastIndexOf(",");
  const decimal = lastPoint > lastComma ? "." : lastComma > lastPoint ? "," : null;
  const [whole, fraction = ""] = decimal
    ? [number.slice(0, number.lastIndexOf(decimal)), number.slice(number.lastIndexOf(decimal) + 1)]
    : [number];
  const group = decimal === "." ? "," : ".";
  const digits = whole.includes(group) && /^\d{1,3}(?:[.,]\d{3})+$/.test(whole) ? whole.split(group).join("") : whole;
  if (!/^\d+$/.test(digits) || !/^\d*$/.test(fraction) || /[1-9]/.test(fraction.slice(2))) return null;
  const cents = Number(digits) * 100 + Number(fraction.slice(0, 2).padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents <= 99_999_999_999_999 ? sign * cents : null;
}

function clean(value: string | null) {
  return value?.replace(/\s+/g, " ").trim() || null;
}

function lineIndex(text: string) {
  const breaks: number[] = [];
  for (let index = text.indexOf("\n"); index >= 0; index = text.indexOf("\n", index + 1)) breaks.push(index);
  return (offset: number) => {
    let low = 0;
    let high = breaks.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (breaks[middle] < offset) low = middle + 1;
      else high = middle;
    }
    return low + 1;
  };
}

export function parseStatementOfx(bytes: Uint8Array): OfxStatement {
  if (!isOfxStatement(bytes)) throw new OfxError("notOfx");
  const text = decodeOfx(bytes);
  const root = parseTree(text);
  const lineAt = lineIndex(text);
  const statements = findAll(root, "STMTRS");
  if (!statements.length) {
    if (findAll(root, "CCSTMTRS").length) throw new OfxError("creditCard");
    const failed = findAll(root, "STMTTRNRS").some((response) => leaf(response, "STATUS", "SEVERITY") === "ERROR");
    throw new OfxError(failed ? "statementError" : "noStatement");
  }
  const accounts = new Set(
    statements.map(
      (statement) => `${leaf(statement, "BANKACCTFROM", "BANKID")}|${leaf(statement, "BANKACCTFROM", "ACCTID")}`,
    ),
  );
  if (accounts.size > 1) throw new OfxError("multipleAccounts");

  const raw: { node: OfxNode; row: CsvRow | null; code?: CsvIssueCode }[] = [];
  for (const statement of statements) {
    for (const transaction of findAll(statement, "STMTTRN")) {
      const line = lineAt(transaction.offset);
      const date = parseOfxDate(leaf(transaction, "DTPOSTED") ?? leaf(transaction, "DTUSER"));
      if (!date) {
        raw.push({ node: transaction, row: null, code: "invalidDate" });
        continue;
      }
      let amountCents = parseOfxAmount(leaf(transaction, "TRNAMT"));
      if (amountCents !== null && amountCents > 0 && debitTypes.has(leaf(transaction, "TRNTYPE")?.toUpperCase() ?? ""))
        amountCents = -amountCents;
      if (amountCents === null || amountCents === 0) {
        raw.push({ node: transaction, row: null, code: "invalidAmount" });
        continue;
      }
      const name = clean(leaf(transaction, "NAME") ?? leaf(transaction, "PAYEE", "NAME"));
      const memo = clean(leaf(transaction, "MEMO"));
      const description = name ?? memo;
      if (!description) {
        raw.push({ node: transaction, row: null, code: "missingDescription" });
        continue;
      }
      const detail = name && memo && memo.toLowerCase() !== name.toLowerCase() ? memo : null;
      raw.push({
        node: transaction,
        row: {
          line,
          date,
          description,
          detail,
          amountCents,
          balanceCents: null,
          externalId: clean(leaf(transaction, "FITID")),
          category: null,
        },
      });
    }
  }

  const contents = new Map<string, Set<string>>();
  for (const { row } of raw) {
    if (!row?.externalId) continue;
    const key = JSON.stringify([row.date, row.amountCents, row.description, row.detail]);
    contents.set(row.externalId, (contents.get(row.externalId) ?? new Set()).add(key));
  }
  const rows: CsvRow[] = [];
  const issues: CsvIssue[] = [];
  for (const { node, row, code } of raw) {
    if (!row) {
      issues.push({ line: lineAt(node.offset), code: code ?? "malformedRow" });
      continue;
    }
    const reused = row.externalId && (contents.get(row.externalId)?.size ?? 0) > 1;
    rows.push(reused ? { ...row, externalId: null } : row);
  }

  const latest = statements
    .map((statement) => ({
      asOf: leaf(statement, "LEDGERBAL", "DTASOF") ?? "",
      cents: parseOfxAmount(leaf(statement, "LEDGERBAL", "BALAMT")),
    }))
    .filter((balance) => balance.cents !== null)
    .sort((a, b) => a.asOf.localeCompare(b.asOf))
    .at(-1);
  const first = statements[0];
  return {
    rows,
    issues: issues.sort((a, b) => a.line - b.line),
    closingBalanceCents: issues.length === 0 ? (latest?.cents ?? null) : null,
    account: {
      bankId: leaf(first, "BANKACCTFROM", "BANKID"),
      accountId: leaf(first, "BANKACCTFROM", "ACCTID"),
      currency: leaf(first, "CURDEF"),
    },
  };
}
