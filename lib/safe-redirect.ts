export function safeRedirect(target: string | undefined, fallback = "/") {
  if (!target || !target.startsWith("/") || target.startsWith("//") || target.includes("\\")) return fallback;
  return target;
}
