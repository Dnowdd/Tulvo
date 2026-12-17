import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

async function load(path) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

const { isOfxStatement, parseStatementOfx, parseOfxAmount } = await load("../lib/statement-ofx.ts");
const { parseStatementCsv } = await load("../lib/statement-csv.ts");
const { identifyStatementRows } = await load("../lib/statement-identity.ts");

const fixture = (name) => new Uint8Array(readFileSync(new URL(`./fixtures/ofx/${name}`, import.meta.url)));
const ofx = (text, encoding = "utf8") => new Uint8Array(Buffer.from(text, encoding));

function sgml(transactions, extra = "") {
  return [
    "OFXHEADER:100",
    "DATA:OFXSGML",
    "VERSION:102",
    "ENCODING:USASCII",
    "CHARSET:1252",
    "",
    "<OFX>",
    "<BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL",
    "<BANKACCTFROM><BANKID>0260<ACCTID>1</BANKACCTFROM>",
    "<BANKTRANLIST>",
    transactions,
    "</BANKTRANLIST>",
    extra,
    "</STMTRS></STMTTRNRS></BANKMSGSRSV1>",
    "</OFX>",
  ].join("\n");
}

test("reads a Nubank-like OFX 1.02 SGML file encoded in Windows-1252", () => {
  const file = fixture("nubank-102-cp1252.ofx");
  assert.equal(isOfxStatement(file), true);
  const { rows, issues, closingBalanceCents, account } = parseStatementOfx(file);
  assert.deepEqual(issues, []);
  assert.deepEqual(account, { bankId: "0260", accountId: "1234567-8", currency: "BRL" });
  assert.deepEqual(
    rows.map((row) => [row.date, row.amountCents, row.externalId]),
    [
      ["2026-11-03", 350000, "65f1a3c2-0b7e-4c1a-9d3e-1a2b3c4d5e01"],
      ["2026-11-05", -8990, "65f1a3c2-0b7e-4c1a-9d3e-1a2b3c4d5e02"],
      ["2026-11-10", -125000, "65f1a3c2-0b7e-4c1a-9d3e-1a2b3c4d5e03"],
      ["2026-11-15", -4537, "65f1a3c2-0b7e-4c1a-9d3e-1a2b3c4d5e04"],
    ],
  );
  assert.equal(
    rows[0].description,
    "Transferência recebida pelo Pix - JOÃO DA SILVA - •••.123.456-•• - BCO DO BRASIL S.A.",
  );
  assert.equal(rows[1].description, "Compra no débito - Padaria Pão de Açúcar");
  assert.equal(rows[3].description, "Transferência enviada pelo Pix - Açaí & Cia - 12.345.678/0001-90");
  assert.equal(rows[0].detail, null);
  assert.equal(rows[0].balanceCents, null);
  assert.equal(closingBalanceCents, 361473);
  assert.ok(rows.every((row, index) => index === 0 || row.line > rows[index - 1].line));
});

test("reads an OFX 2.x XML file with names, memos, payees and comma amounts", () => {
  const file = fixture("xml-220.ofx");
  assert.equal(isOfxStatement(file), true);
  const { rows, issues, closingBalanceCents, account } = parseStatementOfx(file);
  assert.deepEqual(issues, []);
  assert.equal(account.accountId, "45678-9");
  assert.deepEqual(
    rows.map((row) => [row.date, row.amountCents, row.description, row.detail, row.externalId]),
    [
      ["2026-11-05", 720000, "SALARIO EMPRESA LTDA", "Crédito de salário", "202611050001"],
      ["2026-11-08", -31245, "ENEL SP", null, "202611080002"],
      ["2026-11-12", -123450, "Mercado Livre & Cia", null, "202611120003"],
    ],
  );
  assert.equal(closingBalanceCents, 565305);
});

test("honors a UTF-8 body even when the header declares Windows-1252", () => {
  const { rows } = parseStatementOfx(
    ofx(sgml("<STMTTRN><DTPOSTED>20261101<TRNAMT>-10.00<FITID>a<MEMO>Café São João</STMTTRN>")),
  );
  assert.equal(rows[0].description, "Café São João");
});

test("decodes Latin-1 bytes when the header says nothing useful", () => {
  const text = sgml("<STMTTRN><DTPOSTED>20261101<TRNAMT>-10.00<FITID>a<MEMO>Farmácia</STMTTRN>").replace(
    "CHARSET:1252",
    "CHARSET:NONE",
  );
  assert.equal(parseStatementOfx(ofx(text, "latin1")).rows[0].description, "Farmácia");
});

test("rejects credit card statements with a dedicated error", () => {
  const file = fixture("credit-card-102.ofx");
  assert.equal(isOfxStatement(file), true);
  assert.throws(() => parseStatementOfx(file), { code: "creditCard" });
});

test("detects OFX by content, not by name, and leaves CSV alone", () => {
  assert.equal(isOfxStatement(ofx("Data;Descrição;Valor\n01/11/2026;Pix;10,00\n")), false);
  assert.equal(isOfxStatement(ofx("<OFX><BANKMSGSRSV1></BANKMSGSRSV1></OFX>")), true);
  assert.throws(() => parseStatementOfx(ofx("Data,Valor\n2026-11-01,10\n")), { code: "notOfx" });
});

test("explains malformed files", () => {
  assert.throws(() => parseStatementOfx(ofx("OFXHEADER:100\nDATA:OFXSGML\n\nnothing here")), { code: "notOfx" });
  assert.throws(
    () => parseStatementOfx(ofx(sgml("<STMTTRN><DTPOSTED>20261101<TRNAMT>-10.00<MEMO>a").replace("</OFX>", ""))),
    { code: "malformed" },
  );
  assert.throws(
    () =>
      parseStatementOfx(
        ofx(
          sgml("<STMTTRN><DTPOSTED>20261101<TRNAMT>-1<MEMO>a\n<STMTTRN><DTPOSTED>20261102<TRNAMT>-2<MEMO>b</STMTTRN>"),
        ),
      ),
    { code: "malformed" },
  );
  assert.throws(() => parseStatementOfx(ofx("OFXHEADER:100\n\n<OFX><SIGNONMSGSRSV1></SIGNONMSGSRSV1></OFX>")), {
    code: "noStatement",
  });
  assert.throws(
    () =>
      parseStatementOfx(
        ofx(
          "<OFX><BANKMSGSRSV1><STMTTRNRS><STATUS><CODE>2000<SEVERITY>ERROR</STATUS></STMTTRNRS></BANKMSGSRSV1></OFX>",
        ),
      ),
    { code: "statementError" },
  );
  assert.throws(() => parseStatementOfx(ofx("﻿".repeat(0) + "\xff\xfe<OFX>", "latin1")), {
    code: "notOfx",
  });
});

test("rejects files with more than one bank account", () => {
  const statement = (id) =>
    `<STMTTRNRS><STMTRS><CURDEF>BRL<BANKACCTFROM><BANKID>1<ACCTID>${id}</BANKACCTFROM><BANKTRANLIST></BANKTRANLIST></STMTRS></STMTTRNRS>`;
  assert.throws(
    () => parseStatementOfx(ofx(`<OFX><BANKMSGSRSV1>${statement("A")}${statement("B")}</BANKMSGSRSV1></OFX>`)),
    { code: "multipleAccounts" },
  );
});

test("reports bad lines as issues and skips the closing balance", () => {
  const { rows, issues, closingBalanceCents } = parseStatementOfx(
    ofx(
      sgml(
        [
          "<STMTTRN><DTPOSTED>20261131<TRNAMT>-1.00<FITID>a<MEMO>x</STMTTRN>",
          "<STMTTRN><DTPOSTED>20261101<TRNAMT>abc<FITID>b<MEMO>x</STMTTRN>",
          "<STMTTRN><DTPOSTED>20261101<TRNAMT>0.00<FITID>c<MEMO>x</STMTTRN>",
          "<STMTTRN><DTPOSTED>20261101<TRNAMT>-5.00<FITID>d</STMTTRN>",
          "<STMTTRN><DTPOSTED>20261101<TRNAMT>-5.00<FITID>e<MEMO>ok</STMTTRN>",
        ].join("\n"),
        "<LEDGERBAL><BALAMT>10.00<DTASOF>20261130</LEDGERBAL>",
      ),
    ),
  );
  assert.deepEqual(
    issues.map((issue) => issue.code),
    ["invalidDate", "invalidAmount", "invalidAmount", "missingDescription"],
  );
  assert.equal(rows.length, 1);
  assert.equal(closingBalanceCents, null);
});

test("parses OFX amounts in both decimal styles and flips positive debits", () => {
  assert.equal(parseOfxAmount("-1234.5"), -123450);
  assert.equal(parseOfxAmount("1.234,56"), 123456);
  assert.equal(parseOfxAmount("+0,99"), 99);
  assert.equal(parseOfxAmount("10.000"), 1000);
  assert.equal(parseOfxAmount("10.123"), null);
  assert.equal(parseOfxAmount("12a"), null);
  const { rows } = parseStatementOfx(
    ofx(sgml("<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261101<TRNAMT>25.00<FITID>a<MEMO>Tarifa</STMTTRN>")),
  );
  assert.equal(rows[0].amountCents, -2500);
});

test("keeps FITIDs stable across two imports so the second one is recognized", () => {
  const november = identifyStatementRows(parseStatementOfx(fixture("nubank-102-cp1252.ofx")).rows).rows;
  const december = identifyStatementRows(parseStatementOfx(fixture("nubank-102-cp1252-december.ofx")).rows).rows;
  const known = new Map(november.map((row) => [row.fingerprint, row.externalId]));
  assert.deepEqual(
    december.filter((row) => known.has(row.fingerprint)).map((row) => row.externalId),
    ["65f1a3c2-0b7e-4c1a-9d3e-1a2b3c4d5e03", "65f1a3c2-0b7e-4c1a-9d3e-1a2b3c4d5e04"],
  );
  assert.deepEqual(
    december.filter((row) => !known.has(row.fingerprint)).map((row) => row.description),
    ["Reembolso recebido - Farmácia São Paulo"],
  );
});

test("drops a FITID that a bank reused for different transactions in one file", () => {
  const { rows } = parseStatementOfx(
    ofx(
      sgml(
        [
          "<STMTTRN><DTPOSTED>20261101<TRNAMT>-5.00<FITID>0001<MEMO>Coffee</STMTTRN>",
          "<STMTTRN><DTPOSTED>20261101<TRNAMT>-7.00<FITID>0001<MEMO>Bakery</STMTTRN>",
          "<STMTTRN><DTPOSTED>20261102<TRNAMT>-9.00<FITID>0002<MEMO>Bus</STMTTRN>",
        ].join("\n"),
      ),
    ),
  );
  assert.deepEqual(
    rows.map((row) => row.externalId),
    [null, null, "0002"],
  );
  assert.equal(identifyStatementRows(rows).issues.length, 0);
});

test("flags an exact FITID repeat inside one file like the CSV path", () => {
  const line = "<STMTTRN><DTPOSTED>20261101<TRNAMT>-5.00<FITID>0001<MEMO>Coffee</STMTTRN>";
  const { rows } = parseStatementOfx(ofx(sgml(`${line}\n${line}`)));
  assert.deepEqual(
    identifyStatementRows(rows).issues.map((issue) => issue.code),
    ["idRepeated"],
  );
});

test("produces the same row shape as the CSV parser", () => {
  const [csvRow] = parseStatementCsv(ofx("Data,Valor,Identificador,Descrição\n2026-11-30,-18.07,0007,Store\n")).rows;
  const [ofxRow] = parseStatementOfx(fixture("xml-220.ofx")).rows;
  assert.deepEqual(Object.keys(ofxRow).sort(), Object.keys(csvRow).sort());
});
