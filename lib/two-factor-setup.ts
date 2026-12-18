export function totpSecretFromUri(uri: string) {
  try {
    const url = new URL(uri);
    if (url.protocol !== "otpauth:") return "";
    return (url.searchParams.get("secret") ?? "").toUpperCase();
  } catch {
    return "";
  }
}

export function groupSecret(secret: string) {
  return (
    secret
      .replace(/\s+/g, "")
      .toUpperCase()
      .match(/.{1,4}/g)
      ?.join(" ") ?? ""
  );
}

export function normalizeTotpCode(input: string) {
  return input.replace(/\D/g, "").slice(0, 6);
}

export function normalizeBackupCode(input: string) {
  return input.trim().replace(/\s+/g, "");
}

export function backupCodesText(codes: string[], header: string) {
  return `${header}\n\n${codes.map((code) => `- ${code}`).join("\n")}\n`;
}
