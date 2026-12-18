"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Spinner } from "@/components/auth/AuthShell";
import { startDemo } from "@/lib/actions/demo";

export function DemoButton({ divider = true }: { divider?: boolean }) {
  const t = useTranslations("auth.demo");
  const [state, action, pending] = useActionState(async () => (await startDemo()) ?? null, null);
  return (
    <form action={action} className="flex flex-col gap-2">
      {divider && (
        <div className="flex items-center gap-3 text-xs text-faint">
          <span className="h-px flex-1 bg-border" />
          {t("or")}
          <span className="h-px flex-1 bg-border" />
        </div>
      )}
      <button
        type="submit"
        disabled={pending}
        className="flex h-11.5 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-surface text-[14px] font-semibold text-text ring-1 ring-border transition hover:bg-surface-2 active:scale-[0.98] disabled:cursor-default disabled:opacity-70"
      >
        {pending && <Spinner />}
        {pending ? t("starting") : t("start")}
      </button>
      {state?.error && (
        <p role="alert" className="text-center text-[13px] text-neg">
          {state.error}
        </p>
      )}
    </form>
  );
}
