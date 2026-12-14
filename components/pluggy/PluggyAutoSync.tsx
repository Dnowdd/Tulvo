"use client";

import { useEffect } from "react";
import { refreshPluggySavings } from "@/lib/actions/pluggy-savings";
import { syncDuePluggyLinks } from "@/lib/actions/pluggy-sync";

const CHECK_INTERVAL = 15 * 60_000;

export function PluggyAutoSync() {
  useEffect(() => {
    let fetching = false;
    let lastCheck = 0;

    async function check() {
      if (fetching || document.visibilityState !== "visible" || Date.now() - lastCheck < CHECK_INTERVAL) return;
      lastCheck = Date.now();
      fetching = true;
      try {
        await Promise.allSettled([syncDuePluggyLinks(), refreshPluggySavings({ automatic: true })]);
      } finally {
        fetching = false;
      }
    }

    const run = () => {
      void check().catch(() => undefined);
    };
    const initial = window.setTimeout(run, 1500);
    const interval = window.setInterval(run, CHECK_INTERVAL);
    document.addEventListener("visibilitychange", run);

    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", run);
    };
  }, []);

  return null;
}
