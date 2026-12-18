"use client";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallMode = "prompt" | "ios" | null;

const DISMISS_KEY = "tulvo-install-dismissed";

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let dismissed = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

if (typeof window !== "undefined") {
  try {
    dismissed = localStorage.getItem(DISMISS_KEY) === "1";
  } catch {}
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferred = null;
    emit();
  });
}

export function subscribeInstall(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getInstallMode(): InstallMode {
  if (installed || dismissed || isStandalone()) return null;
  if (deferred) return "prompt";
  if (isIos()) return "ios";
  return null;
}

export function getServerInstallMode(): InstallMode {
  return null;
}

export async function promptInstall() {
  const event = deferred;
  if (!event) return;
  deferred = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === "accepted") installed = true;
  emit();
}

export function dismissInstall() {
  dismissed = true;
  try {
    localStorage.setItem(DISMISS_KEY, "1");
  } catch {}
  emit();
}
