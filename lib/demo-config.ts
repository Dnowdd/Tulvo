export const DEMO_EMAIL = (process.env.DEMO_EMAIL ?? "demo@minhasfinancas.app").toLowerCase();
export const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? "demo-minhas-financas";

export function demoEnabled() {
  return process.env.DEMO_MODE === "on";
}

export function isDemoEmail(email: string | null | undefined) {
  return typeof email === "string" && email.trim().toLowerCase() === DEMO_EMAIL;
}
