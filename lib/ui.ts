export const num = "tabular-nums tracking-[-0.01em]";

export const page = "mx-auto flex w-full max-w-[1440px] flex-col gap-(--gap) px-4 pt-4 pb-6 md:px-6 md:pt-5 lg:px-8";

export const statGrid = "grid grid-cols-12 gap-3 md:gap-(--gap)";

export const card =
  "flex min-w-0 flex-col rounded-card bg-surface p-(--pad) shadow-card ring-1 ring-border/60 transition-colors duration-400";

const btnBase =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-1.75 whitespace-nowrap rounded-full px-4.5 text-[13.5px] font-semibold transition-[background,box-shadow,transform,color,filter] duration-200 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-55 disabled:active:scale-100";
export const btn = `${btnBase} bg-surface-2 text-text hover:bg-surface-hover`;
export const btnAccent = `${btnBase} bg-ink text-ink-text shadow-[0_1px_2px_rgba(0,0,0,0.12)] hover:shadow-[0_8px_20px_-8px_rgba(0,0,0,0.45)] hover:brightness-110`;
export const btnBrand = `${btnBase} bg-accent text-accent-text shadow-[0_8px_20px_-10px_var(--accent)] hover:brightness-110`;

export const iconBtn =
  "relative flex size-10 cursor-pointer items-center justify-center rounded-full bg-surface-2 text-muted transition-[background,color,transform] duration-200 hover:bg-surface-hover hover:text-text active:scale-[0.92]";

export const label = "whitespace-nowrap text-[14px] font-semibold text-text";

export const link =
  "inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-text";

export const row =
  "-mx-2 flex cursor-pointer items-center gap-3 rounded-[14px] p-2 transition-colors hover:bg-surface-2";

export const cardlet =
  "block cursor-pointer rounded-[18px] bg-surface-2 p-3.5 transition duration-200 hover:-translate-y-0.5 hover:bg-surface-hover";

export const txRow = "-mx-2 cursor-pointer rounded-[14px] px-2 py-2.5 transition-colors hover:bg-surface-2";

export const txIco = "flex size-9 flex-none items-center justify-center rounded-full bg-surface-2";

export const tag = "whitespace-nowrap rounded-full px-2.5 py-0.75 text-[11px] font-semibold";

export const chip =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[12.5px] font-semibold ring-1 ring-border transition-colors hover:bg-surface-2";

export const field = "flex flex-col gap-2";
export const fieldLabel = "flex items-center justify-between gap-2.5 text-[13px] font-semibold text-muted";
export const inputWrap =
  "flex h-11.5 items-center gap-1.75 rounded-field bg-surface-2 px-3.5 ring-1 ring-transparent transition focus-within:bg-surface focus-within:ring-accent focus-within:shadow-[0_0_0_4px_var(--accent-soft)]";

export const search =
  "flex h-11 w-[300px] cursor-text items-center gap-2.25 rounded-full bg-surface-2 px-4 text-faint ring-1 ring-transparent transition hover:ring-border focus-within:bg-surface focus-within:ring-accent focus-within:shadow-[0_0_0_4px_var(--accent-soft)]";
export const searchInput = "w-full bg-transparent text-[13.5px] text-text outline-none placeholder:text-faint";

export const emptyIc = "flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent-soft-text";

export const logo = "flex size-9 flex-none items-center justify-center rounded-[12px] bg-accent text-accent-text";

export const avatar = "flex flex-none items-center justify-center rounded-full bg-accent font-bold text-accent-text";

export const popover = "rounded-[20px] bg-surface p-1.5 shadow-popover ring-1 ring-border/70";

export const menuItem =
  "flex w-full cursor-pointer items-center gap-2.75 rounded-[14px] px-2.5 py-2.25 text-left text-[13.5px] font-semibold text-text transition-colors hover:bg-surface-2";
