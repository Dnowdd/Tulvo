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

const { parseUserAgent, maskIp } = await load("../lib/user-agent.ts");

const UA = {
  chromeMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  safariIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  edgeWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  firefoxLinux: "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  chromeAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  samsungTablet:
    "Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Safari/537.36",
  ipad: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1",
  opera:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/116.0.0.0",
};

test("parses common desktop browsers", () => {
  assert.deepEqual(parseUserAgent(UA.chromeMac), { browser: "Chrome", os: "macOS", device: "desktop" });
  assert.deepEqual(parseUserAgent(UA.edgeWindows), { browser: "Edge", os: "Windows", device: "desktop" });
  assert.deepEqual(parseUserAgent(UA.firefoxLinux), { browser: "Firefox", os: "Linux", device: "desktop" });
  assert.deepEqual(parseUserAgent(UA.opera), { browser: "Opera", os: "Windows", device: "desktop" });
});

test("parses phones and tablets", () => {
  assert.deepEqual(parseUserAgent(UA.safariIphone), { browser: "Safari", os: "iOS", device: "mobile" });
  assert.deepEqual(parseUserAgent(UA.chromeAndroid), { browser: "Chrome", os: "Android", device: "mobile" });
  assert.deepEqual(parseUserAgent(UA.samsungTablet), { browser: "Samsung Internet", os: "Android", device: "tablet" });
  assert.deepEqual(parseUserAgent(UA.ipad), { browser: "Chrome", os: "iPadOS", device: "tablet" });
});

test("falls back when the user agent is missing or unknown", () => {
  assert.deepEqual(parseUserAgent(null), { browser: null, os: null, device: "desktop" });
  assert.deepEqual(parseUserAgent("curl/8.5.0"), { browser: null, os: null, device: "desktop" });
});

test("masks the last two IPv4 octets", () => {
  assert.equal(maskIp("189.45.120.7"), "189.45.•.•");
  assert.equal(maskIp("::ffff:10.0.0.12"), "10.0.•.•");
});

test("keeps only the first two IPv6 groups", () => {
  assert.equal(maskIp("2804:14c:5b80:8f1a::1"), "2804:14c:•:•");
  assert.equal(maskIp("2804:07f0:9282:5de5:0000:0000:0000:0000"), "2804:7f0:•:•");
  assert.equal(maskIp("::1"), "::1");
  assert.equal(maskIp("0000:0000:0000:0000:0000:0000:0000:0001"), "::1");
  assert.equal(maskIp("2001:0db8:0000:0000:0000:ff00:0042:8329"), "2001:db8:•:•");
  assert.equal(maskIp("fe80::"), "fe80:0:•:•");
});

test("returns null for empty or invalid addresses", () => {
  assert.equal(maskIp(""), null);
  assert.equal(maskIp(null), null);
  assert.equal(maskIp("unknown"), null);
  assert.equal(maskIp("1:2:3"), null);
  assert.equal(maskIp("0000:0000:0000:0000:0000:0000:0000:0000"), null);
  assert.equal(maskIp("::"), null);
  assert.equal(maskIp("1::2::3"), null);
});
