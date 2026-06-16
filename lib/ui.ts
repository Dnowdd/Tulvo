// Blocos de classes Tailwind reutilizados em vários componentes.

export const num = "tabular-nums tracking-[-0.01em]";

export const page = "flex flex-col gap-(--gap) px-7.5 pt-2 pb-9.5 motion-safe:animate-page";

export const statGrid = "grid grid-cols-12 gap-(--gap)";

export const card =
  "flex min-w-0 flex-col rounded-card border border-border bg-surface p-(--pad) shadow-card transition-colors duration-400";

const btnBase =
  "inline-flex h-10 cursor-pointer items-center gap-1.75 whitespace-nowrap rounded-[22px] px-4 text-[13.5px] font-semibold transition active:scale-[0.97]";
export const btn = `${btnBase} border border-border bg-surface text-text hover:border-border-strong hover:bg-surface-hover`;
export const btnAccent = `${btnBase} border border-transparent bg-accent text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] hover:brightness-[1.07]`;

export const iconBtn =
  "relative flex size-10 cursor-pointer items-center justify-center rounded-field border border-border bg-surface text-muted transition hover:bg-surface-hover hover:text-text active:scale-[0.94]";

export const label = "whitespace-nowrap text-xs font-semibold uppercase tracking-[0.04em] text-muted";

export const link =
  "inline-flex cursor-pointer items-center gap-1 rounded-[7px] px-1.5 py-0.75 text-[13px] font-semibold text-accent-soft-text transition-colors hover:bg-accent-soft";

export const row = "-mx-2 flex cursor-pointer items-center gap-3 rounded-field p-2 transition-colors hover:bg-surface-hover";

export const cardlet =
  "block cursor-pointer rounded-field border border-border bg-surface-2 p-3.5 transition hover:-translate-y-0.5 hover:bg-surface-hover hover:shadow-card";

export const txRow = "-mx-2 cursor-pointer rounded-field px-2 py-2.75 transition-colors hover:bg-surface-hover";

export const txIco = "flex size-8 flex-none items-center justify-center rounded-[9px] border border-border bg-surface-2";

export const tag = "whitespace-nowrap rounded-md px-2 py-0.75 text-[10.5px] font-bold uppercase tracking-[0.04em]";

export const field = "flex flex-col gap-2";
export const fieldLabel = "flex items-center justify-between gap-2.5 text-[13px] font-semibold text-muted";
export const inputWrap =
  "flex h-11.5 items-center gap-1.75 rounded-field border border-border bg-surface-2 px-3.5 transition focus-within:border-accent focus-within:bg-surface focus-within:ring-4 focus-within:ring-accent-soft";

export const search =
  "flex h-10 w-[280px] cursor-text items-center gap-2.25 rounded-[22px] border border-border bg-surface-2 px-3.5 text-faint transition hover:border-border-strong focus-within:border-accent focus-within:bg-surface focus-within:ring-4 focus-within:ring-accent-soft";
export const searchInput = "w-full bg-transparent text-[13.5px] text-text outline-none placeholder:text-faint";

export const emptyIc = "flex size-12 items-center justify-center rounded-[14px] bg-accent-soft text-accent-soft-text";

export const logo = "flex size-8.5 flex-none items-center justify-center rounded-field bg-accent";

export const avatar = "flex flex-none items-center justify-center rounded-full bg-accent font-bold text-accent-text";
