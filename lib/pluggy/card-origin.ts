export function readPluggyCardLast4(value: unknown): string | null {
  return typeof value === "string" && /^[0-9]{4}$/.test(value) ? value : null;
}

export function pluggyReportedCardLast4(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40 || !/^[0-9*xX• -]+$/u.test(value)) return null;
  const terminal = value.trim();
  if (!/^[0-9*xX•]+(?:[ -][0-9*xX•]+)*$/u.test(terminal)) return null;
  const suffix = /[0-9]{4}$/.exec(terminal)?.[0];
  if (!suffix) return null;

  const compact = terminal.replace(/[ -]/g, "");
  if (/^(?:[0-9]{4}|[0-9]{13,19})$/.test(compact)) return suffix;
  return /^[0-9]{0,8}[*xX•]{1,15}[0-9]{4}$/u.test(compact) ? suffix : null;
}
