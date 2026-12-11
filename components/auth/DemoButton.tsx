"use client";

import { useActionState } from "react";
import { Spinner } from "@/components/auth/AuthShell";
import { startDemo } from "@/lib/actions/demo";

export function DemoButton() {
  const [state, action, pending] = useActionState(async () => (await startDemo()) ?? null, null);
  return (
    <form action={action} className="flex flex-col gap-2">
      <div className="flex items-center gap-3 text-xs text-faint">
        <span className="h-px flex-1 bg-border" />
        ou
        <span className="h-px flex-1 bg-border" />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="flex h-11.5 w-full cursor-pointer items-center justify-center gap-2 rounded-field border border-border bg-surface text-[14px] font-semibold text-text transition hover:border-border-strong hover:bg-surface-hover disabled:cursor-default disabled:opacity-70"
      >
        {pending && <Spinner />}
        {pending ? "Abrindo a demonstração…" : "Explorar com dados de exemplo"}
      </button>
      {state?.error && (
        <p role="alert" className="text-center text-[13px] text-neg">
          {state.error}
        </p>
      )}
    </form>
  );
}
