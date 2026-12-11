export type CsvDelimiter = "," | ";" | "\t" | "|";
export type CsvProfile = "santander" | "nubank" | "custom";
export type CsvDateFormat = "auto" | "dmy" | "mdy" | "ymd";
export type CsvAmountFormat = "auto" | "decimal-comma" | "decimal-point";
export type CsvOrder = "auto" | "oldest-first" | "newest-first";

const columns = [
  "date",
  "description",
  "amount",
  "detail",
  "balance",
  "externalId",
  "category",
  "debit",
  "credit",
  "direction",
] as const;

type CsvColumn = (typeof columns)[number];

export type CsvMapping = Partial<Record<CsvColumn, number | null>>;

export interface CsvOptions {
  delimiter?: CsvDelimiter;
  headerRow?: number;
  mapping?: CsvMapping;
  dateFormat?: CsvDateFormat;
  amountFormat?: CsvAmountFormat;
  order?: CsvOrder;
}

export interface CsvInspection {
  delimiter: CsvDelimiter;
  headers: string[];
  headerRow: number;
  profile: CsvProfile;
  mapping: CsvMapping;
}

export interface CsvRow {
  line: number;
  date: string;
  description: string;
  detail: string | null;
  amountCents: number;
  balanceCents: number | null;
  externalId: string | null;
  category: string | null;
}

export type CsvIssueCode =
  | "malformedRow"
  | "invalidDate"
  | "missingDescription"
  | "invalidAmount"
  | "invalidBalance"
  | "idTooLong"
  | "idConflict"
  | "idRepeated";

export interface CsvIssue {
  line: number;
  code: CsvIssueCode;
}

export type CsvErrorCode =
  | "invalidText"
  | "notCsv"
  | "headerNotFound"
  | "invalidOptions"
  | "invalidDelimiter"
  | "invalidHeaderRow"
  | "invalidDateFormat"
  | "invalidAmountFormat"
  | "invalidOrder"
  | "invalidMapping"
  | "missingMappedColumns"
  | "mapDateDescription"
  | "mapAmount"
  | "mapAmountExclusive";

export class CsvError extends Error {
  code: CsvErrorCode;

  constructor(code: CsvErrorCode) {
    super(code);
    this.code = code;
  }
}

interface CsvRecord {
  line: number;
  cells: string[];
  malformed: boolean;
}

const delimiters: CsvDelimiter[] = [";", ",", "\t", "|"];
const dateFormats: CsvDateFormat[] = ["auto", "dmy", "mdy", "ymd"];
const amountFormats: CsvAmountFormat[] = ["auto", "decimal-comma", "decimal-point"];
const orders: CsvOrder[] = ["auto", "oldest-first", "newest-first"];

const aliases: Record<CsvColumn, string[]> = {
  date: [
    "data",
    "data lancamento",
    "data do lancamento",
    "data transacao",
    "data da transacao",
    "data do movimento",
    "data movimentacao",
    "date",
    "posted date",
    "transaction date",
    "booking date",
  ],
  description: [
    "descricao",
    "descricao lancamento",
    "descricao do lancamento",
    "historico",
    "lancamento",
    "movimentacao",
    "description",
    "transaction description",
    "merchant",
    "memo",
    "title",
  ],
  amount: [
    "valor",
    "valor r$",
    "valor do lancamento",
    "valor da transacao",
    "valor transacao",
    "amount",
    "transaction amount",
    "value",
  ],
  detail: [
    "detalhe",
    "detalhes",
    "complemento",
    "observacao",
    "observacoes",
    "detail",
    "details",
    "notes",
    "counterparty",
    "contraparte",
  ],
  balance: ["saldo", "saldo r$", "saldo apos lancamento", "saldo disponivel", "balance", "running balance"],
  externalId: [
    "identificador da transacao",
    "id da transacao",
    "id do lancamento",
    "transaction id",
    "transactionid",
    "external id",
    "fitid",
    "end to end id",
    "endtoendid",
  ],
  category: ["categoria", "categorias", "etiqueta", "etiquetas", "tag", "tags", "category"],
  debit: ["debito", "debito r$", "debit", "saida", "saidas", "valor debito", "debit amount"],
  credit: ["credito", "credito r$", "credit", "entrada", "entradas", "valor credito", "credit amount"],
  direction: ["natureza", "direcao", "direction", "credit debit", "credit/debit", "d/c", "c/d"],
};

function normalizeHeader(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[_–—-]+/g, " ")
    .replace(/[()]/g, "")
    .replace(/\s+/g, " ");
}

function decodeFile(bytes: Uint8Array): string {
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  let text: string;
  try {
    text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    if (encoding !== "utf-8") throw new CsvError("invalidText");
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  if (text.includes("\0")) throw new CsvError("notCsv");
  return text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

function readRecords(text: string, delimiter: CsvDelimiter): CsvRecord[] {
  const records: CsvRecord[] = [];
  let line = 1;
  let start = line;
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let closed = false;
  let malformed = false;

  function finishCell() {
    cells.push(cell.trim());
    cell = "";
    closed = false;
  }

  function finishRecord() {
    finishCell();
    if (malformed || cells.some(Boolean)) records.push({ line: start, cells, malformed });
    cells = [];
    malformed = false;
  }

  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += char;
        index++;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else {
        if (char === "\n") line++;
        cell += char;
      }
    } else if (char === "\n") {
      finishRecord();
      start = ++line;
    } else if (char === delimiter) {
      finishCell();
    } else if (char === '"' && !closed && !cell.trim()) {
      cell = "";
      quoted = true;
    } else if (closed && /\s/.test(char)) {
      continue;
    } else {
      if (closed || char === '"') malformed = true;
      cell += char;
    }
  }

  malformed ||= quoted;
  finishRecord();
  return records;
}

function detectMapping(headers: string[]): CsvMapping {
  const mapping: CsvMapping = {};
  for (const column of columns) {
    const candidates = headers
      .map((name, index) => (aliases[column].includes(name) ? index : -1))
      .filter((index) => index >= 0);
    if (candidates.length === 1) mapping[column] = candidates[0];
  }
  return mapping;
}

function identifyProfile(headers: string[], delimiter: CsvDelimiter): CsvProfile {
  const includes = (fields: string[]) => fields.every((field) => headers.includes(field));
  if (delimiter === ";" && includes(["data", "descricao", "detalhe", "valor", "saldo"])) return "santander";
  if (includes(["data", "descricao", "valor", "identificador"])) return "nubank";
  return "custom";
}

function inspectRecords(text: string, delimiter?: CsvDelimiter, headerRow?: number) {
  let best: { score: number; inspection: CsvInspection; records: CsvRecord[] } | undefined;
  for (const separator of delimiter === undefined ? delimiters : [delimiter]) {
    const records = readRecords(text, separator);
    const headers =
      headerRow === undefined ? records.slice(0, 50) : records.filter((record) => record.line === headerRow);
    for (const [index, record] of headers.entries()) {
      if (record.malformed || record.cells.filter(Boolean).length < 2) continue;
      const normalized = record.cells.map(normalizeHeader);
      const mapping = detectMapping(normalized);
      const profile = identifyProfile(normalized, separator);
      const identifier = normalized.indexOf("identificador");
      if (profile === "nubank" && identifier === normalized.lastIndexOf("identificador"))
        mapping.externalId = identifier;
      const namedFields =
        (mapping.date !== undefined ? 12 : 0) +
        (mapping.description !== undefined ? 8 : 0) +
        (mapping.amount !== undefined || mapping.credit !== undefined || mapping.debit !== undefined ? 8 : 0) +
        Object.keys(mapping).length;
      const comparableRows = headerRow === undefined ? records.slice(index + 1, index + 6) : [];
      const repeatedWidth = comparableRows.filter(
        (next) => next.cells.length === record.cells.length && !next.malformed,
      ).length;
      const hasNumbers = record.cells.some((value) => /^[+-]?\d/.test(value));
      const score = (profile === "custom" ? 0 : 50) + namedFields * 2 + repeatedWidth + (hasNumbers ? 0 : 6);
      if (best && best.score >= score) continue;
      best = {
        score,
        records,
        inspection: { delimiter: separator, headers: record.cells, headerRow: record.line, profile, mapping },
      };
    }
  }
  if (!best) throw new CsvError("headerNotFound");
  return best;
}

export function inspectStatementCsv(bytes: Uint8Array, delimiter?: CsvDelimiter, headerRow?: number): CsvInspection {
  validateOptions({ delimiter, headerRow });
  return inspectRecords(decodeFile(bytes), delimiter, headerRow).inspection;
}

function validateOptions(options: CsvOptions) {
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new CsvError("invalidOptions");
  if (options.delimiter !== undefined && !delimiters.includes(options.delimiter))
    throw new CsvError("invalidDelimiter");
  if (options.headerRow !== undefined && (!Number.isSafeInteger(options.headerRow) || options.headerRow < 1))
    throw new CsvError("invalidHeaderRow");
  if (options.dateFormat !== undefined && !dateFormats.includes(options.dateFormat))
    throw new CsvError("invalidDateFormat");
  if (options.amountFormat !== undefined && !amountFormats.includes(options.amountFormat))
    throw new CsvError("invalidAmountFormat");
  if (options.order !== undefined && !orders.includes(options.order)) throw new CsvError("invalidOrder");
  if (
    options.mapping !== undefined &&
    (!options.mapping || typeof options.mapping !== "object" || Array.isArray(options.mapping))
  ) {
    throw new CsvError("invalidMapping");
  }
}

function validateMapping(mapping: CsvMapping, width: number) {
  for (const column of columns) {
    const index = mapping[column];
    if (index == null) continue;
    if (!Number.isSafeInteger(index) || index < 0 || index >= width) throw new CsvError("missingMappedColumns");
  }
  if (mapping.date == null || mapping.description == null) throw new CsvError("mapDateDescription");
  if (mapping.amount == null && mapping.debit == null && mapping.credit == null) throw new CsvError("mapAmount");
  if (mapping.amount != null && (mapping.debit != null || mapping.credit != null))
    throw new CsvError("mapAmountExclusive");
}

function parseDateValue(value: string, format: Exclude<CsvDateFormat, "auto">): string | null {
  const matching =
    /^(\d{1,4})([-/.])(\d{1,2})\2(\d{1,4})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(
      value,
    );
  if (!matching) return null;
  const [, first, , second, third] = matching;
  const [year, month, day] =
    format === "ymd" ? [first, second, third] : format === "mdy" ? [third, first, second] : [third, second, first];
  if (year.length !== 4 || year === "0000" || month.length > 2 || day.length > 2) return null;
  const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const parsed = new Date(`${iso}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso ? null : iso;
}

function inferDateFormat(values: string[], profile: CsvProfile): CsvDateFormat {
  if (profile !== "custom") return "dmy";
  let dayFirst = false;
  let monthFirst = false;
  for (const value of values) {
    const dmy = parseDateValue(value, "dmy");
    const mdy = parseDateValue(value, "mdy");
    if (dmy && !mdy) dayFirst = true;
    if (mdy && !dmy) monthFirst = true;
  }
  if (dayFirst === monthFirst) return "auto";
  return dayFirst ? "dmy" : "mdy";
}

function readDate(value: string, format: CsvDateFormat, explicit: boolean): string | null {
  if (!explicit && /^\d{4}[-/.]/.test(value)) return parseDateValue(value, "ymd");
  if (format !== "auto") return parseDateValue(value, format);
  const dmy = parseDateValue(value, "dmy");
  const mdy = parseDateValue(value, "mdy");
  return dmy && mdy && dmy !== mdy ? null : (dmy ?? mdy);
}

function inferAmountFormat(values: string[], profile: CsvProfile): CsvAmountFormat {
  if (profile === "santander") return "decimal-comma";
  const point = values.some((value) => /\.\d{1,2}(?!\d)/.test(value) && parseMoney(value, "decimal-point") !== null);
  const comma = values.some((value) => /,\d{1,2}(?!\d)/.test(value) && parseMoney(value, "decimal-comma") !== null);
  if (!point && !comma && profile === "nubank") return "decimal-point";
  if (point === comma) return "auto";
  return point ? "decimal-point" : "decimal-comma";
}

function parseMoney(value: string, format: CsvAmountFormat): number | null {
  let number = value
    .replace(/^(?:\s*R\$|\s*BRL)|(?:R\$\s*|BRL\s*)$/gi, "")
    .trim()
    .replace(/\u2212/g, "-");
  let sign = 1;
  if (number.startsWith("(") && number.endsWith(")")) {
    sign = -1;
    number = number.slice(1, -1).trim();
  } else {
    const leading = /^[+-]/.exec(number);
    const trailing = /[+-]$/.exec(number);
    if (leading && trailing) return null;
    if (leading || trailing) {
      sign = (leading ?? trailing)?.[0] === "-" ? -1 : 1;
      number = (leading ? number.slice(1) : number.slice(0, -1)).trim();
    }
  }
  number = number.replace(/^(R\$|BRL)\s*/i, "").trim();
  const decimal =
    format === "decimal-comma" ? "," : format === "decimal-point" ? "." : /[.,]\d{1,2}$/.exec(number)?.[0][0];
  if (format === "auto" && !decimal && /^\d{1,3}[.,]\d{3}$/.test(number)) return null;
  const sections = decimal ? number.split(decimal) : [number];
  if (sections.length > 2 || (sections[1] !== undefined && !/^\d{1,2}$/.test(sections[1]))) return null;
  const whole = sections[0].replace(/[\u00a0\u202f]/g, " ");
  const grouped =
    decimal === ","
      ? /^\d{1,3}(\.\d{3})+$/
      : decimal === "."
        ? /^\d{1,3}(,\d{3})+$/
        : /^\d{1,3}([.,])\d{3}(?:\1\d{3})*$/;
  if (!/^\d+$/.test(whole) && !grouped.test(whole) && !/^\d{1,3}( \d{3})+$/.test(whole)) return null;
  const cents = Number(whole.replace(/[., ]/g, "")) * 100 + Number((sections[1] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents <= 99_999_999_999_999 ? sign * cents : null;
}

function parseDirection(value: string): number | null {
  const direction = normalizeHeader(value);
  if (["d", "debit", "debito", "saida", "out", "withdrawal"].includes(direction)) return -1;
  if (["c", "credit", "credito", "entrada", "in", "deposit"].includes(direction)) return 1;
  return null;
}

function getClosingBalance(rows: CsvRow[], order: CsvOrder): number | null {
  if (rows.length < 1) return null;
  let ascending = 0;
  let descending = 0;
  let forwardBalances = 0;
  let reverseBalances = 0;
  for (let index = 1; index < rows.length; index++) {
    const previous = rows[index - 1];
    const next = rows[index];
    if (previous.date < next.date) ascending++;
    if (previous.date > next.date) descending++;
    if (previous.balanceCents == null || next.balanceCents == null) continue;
    if (previous.balanceCents + next.amountCents === next.balanceCents) forwardBalances++;
    if (next.balanceCents + previous.amountCents === previous.balanceCents) reverseBalances++;
  }
  if (order === "oldest-first") return rows[rows.length - 1].balanceCents;
  if (order === "newest-first") return rows[0].balanceCents;
  if (ascending && descending) return null;
  if (ascending || (!descending && forwardBalances > reverseBalances)) return rows[rows.length - 1].balanceCents;
  if (descending || reverseBalances > forwardBalances || rows.length === 1) return rows[0].balanceCents;
  return null;
}

export function parseStatementCsv(
  bytes: Uint8Array,
  options: CsvOptions = {},
): {
  rows: CsvRow[];
  issues: CsvIssue[];
  closingBalanceCents: number | null;
} {
  validateOptions(options);
  const { inspection, records } = inspectRecords(decodeFile(bytes), options.delimiter, options.headerRow);
  const mapping = { ...inspection.mapping, ...options.mapping };
  validateMapping(mapping, inspection.headers.length);
  const data = records.filter((record) => record.line > inspection.headerRow);
  const sample = data.filter((record) => !record.malformed && record.cells.length === inspection.headers.length);
  const value = (record: CsvRecord, column: CsvColumn) => {
    const position = mapping[column];
    return position == null ? "" : (record.cells[position] ?? "");
  };
  const dateOption = options.dateFormat ?? "auto";
  const explicitDateFormat = dateOption !== "auto";
  const dateFormat = explicitDateFormat
    ? dateOption
    : inferDateFormat(
        sample.map((record) => value(record, "date")),
        inspection.profile,
      );
  const amountFormat =
    options.amountFormat && options.amountFormat !== "auto"
      ? options.amountFormat
      : inferAmountFormat(
          sample.flatMap((record) =>
            (["amount", "balance", "debit", "credit"] as const).map((key) => value(record, key)),
          ),
          inspection.profile,
        );
  const rows: CsvRow[] = [];
  const issues: CsvIssue[] = [];

  for (const record of data) {
    const get = (column: CsvColumn) => value(record, column);
    const issue = (code: CsvIssueCode) => issues.push({ line: record.line, code });
    if (record.malformed || record.cells.length !== inspection.headers.length) {
      issue("malformedRow");
      continue;
    }
    const date = readDate(get("date"), dateFormat, explicitDateFormat);
    const description = get("description");
    if (!date || !description) {
      issue(!date ? "invalidDate" : "missingDescription");
      continue;
    }
    let amountCents = parseMoney(get("amount"), amountFormat);
    if (mapping.amount == null) {
      const debit = get("debit") ? parseMoney(get("debit"), amountFormat) : 0;
      const credit = get("credit") ? parseMoney(get("credit"), amountFormat) : 0;
      if (debit !== null && credit !== null && credit >= 0 && !(debit && credit))
        amountCents = credit - Math.abs(debit);
    } else if (mapping.direction != null) {
      const direction = parseDirection(get("direction"));
      amountCents =
        direction !== null && amountCents !== null && !(direction === 1 && amountCents < 0)
          ? direction * Math.abs(amountCents)
          : null;
    }
    if (amountCents === null || amountCents === 0) {
      issue("invalidAmount");
      continue;
    }
    const balanceCents = get("balance") ? parseMoney(get("balance"), amountFormat) : null;
    if (get("balance") && balanceCents === null) {
      issue("invalidBalance");
      continue;
    }
    rows.push({
      line: record.line,
      date,
      description,
      detail: get("detail") || null,
      amountCents,
      balanceCents,
      externalId: get("externalId") || null,
      category: get("category") || null,
    });
  }

  return {
    rows,
    issues,
    closingBalanceCents: issues.length === 0 ? getClosingBalance(rows, options.order ?? "auto") : null,
  };
}
