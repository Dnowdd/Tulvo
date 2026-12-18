import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

async function load(path) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

const { totpSecretFromUri, groupSecret, normalizeTotpCode, normalizeBackupCode, backupCodesText } =
  await load("../lib/two-factor-setup.ts");

test("reads the secret from an otpauth URI", () => {
  const uri = "otpauth://totp/Tulvo:ana%40example.com?secret=jbswy3dpehpk3pxp&issuer=Tulvo&digits=6&period=30";
  assert.equal(totpSecretFromUri(uri), "JBSWY3DPEHPK3PXP");
});

test("ignores URIs that are not otpauth or are malformed", () => {
  assert.equal(totpSecretFromUri("https://example.com/?secret=ABC"), "");
  assert.equal(totpSecretFromUri("not a uri"), "");
  assert.equal(totpSecretFromUri("otpauth://totp/Tulvo:x"), "");
});

test("groups the manual key in blocks of four", () => {
  assert.equal(groupSecret("jbswy3dpehpk3pxp"), "JBSW Y3DP EHPK 3PXP");
  assert.equal(groupSecret("ABCDEFGHIJ"), "ABCD EFGH IJ");
  assert.equal(groupSecret(""), "");
});

test("keeps only the first six digits of a TOTP code", () => {
  assert.equal(normalizeTotpCode("123 456"), "123456");
  assert.equal(normalizeTotpCode("12a3-45678"), "123456");
  assert.equal(normalizeTotpCode("abc"), "");
});

test("strips whitespace from backup codes but keeps the dash and case", () => {
  assert.equal(normalizeBackupCode("  aB3dE-fG4hI \n"), "aB3dE-fG4hI");
});

test("builds the backup codes file", () => {
  assert.equal(backupCodesText(["aaaaa-bbbbb", "ccccc-ddddd"], "Header"), "Header\n\n- aaaaa-bbbbb\n- ccccc-ddddd\n");
});
