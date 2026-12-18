export type DeviceKind = "desktop" | "mobile" | "tablet";

export interface ParsedUserAgent {
  browser: string | null;
  os: string | null;
  device: DeviceKind;
}

const BROWSERS: [RegExp, string][] = [
  [/EdgA?\/|Edg\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/SamsungBrowser\//, "Samsung Internet"],
  [/Brave\//, "Brave"],
  [/Vivaldi\//, "Vivaldi"],
  [/YaBrowser\//, "Yandex"],
  [/FxiOS\/|Firefox\//, "Firefox"],
  [/CriOS\/|Chrome\/|Chromium\//, "Chrome"],
  [/Version\/[\d.]+.*Safari\//, "Safari"],
];

export function parseUserAgent(ua: string | null | undefined): ParsedUserAgent {
  const value = ua ?? "";
  const browser = BROWSERS.find(([pattern]) => pattern.test(value))?.[1] ?? null;

  let os: string | null = null;
  if (/iPad/.test(value)) os = "iPadOS";
  else if (/iPhone|iPod/.test(value)) os = "iOS";
  else if (/Android/.test(value)) os = "Android";
  else if (/CrOS/.test(value)) os = "ChromeOS";
  else if (/Windows/.test(value)) os = "Windows";
  else if (/Mac OS X|Macintosh/.test(value)) os = "macOS";
  else if (/Linux/.test(value)) os = "Linux";

  let device: DeviceKind = "desktop";
  if (/iPad|Tablet/.test(value) || (/Android/.test(value) && !/Mobile/.test(value))) device = "tablet";
  else if (/Mobi|iPhone|iPod|Android/.test(value)) device = "mobile";

  return { browser, os, device };
}

export function maskIp(ip: string | null | undefined) {
  const value = (ip ?? "").trim();
  if (!value) return null;
  const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  const address = mapped ? mapped[1] : value;
  const v4 = address.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (v4) return `${v4[1]}.${v4[2]}.•.•`;
  if (address.includes(":")) {
    const groups = expandIpv6(address);
    if (!groups || groups.every((group) => group === 0)) return null;
    if (groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1) return "::1";
    return `${groups
      .slice(0, 2)
      .map((group) => group.toString(16))
      .join(":")}:•:•`;
  }
  return null;
}

function expandIpv6(address: string) {
  const halves = address.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const parts = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (!parts.every((part) => /^[0-9a-f]{1,4}$/i.test(part))) return null;
  return parts.map((part) => parseInt(part, 16));
}
