import type { ReactNode } from "react";
import { hueColor } from "@/lib/colors";

const base =
  "inline-flex h-5.5 max-w-40 shrink-0 items-center gap-1.25 rounded-full pr-2 pl-1.75 text-[11px] leading-none font-semibold text-text";

function tint(hue: number) {
  return { background: `color-mix(in srgb, ${hueColor(hue)} 15%, transparent)` };
}

function Content({ name, hue }: { name: string; hue: number }) {
  return (
    <>
      <span aria-hidden="true" className="size-1.75 shrink-0 rounded-full" style={{ background: hueColor(hue) }} />
      <span className="truncate">{name}</span>
    </>
  );
}

export function TagChip({ name, hue, children }: { name: string; hue: number; children?: ReactNode }) {
  return (
    <span className={base} style={tint(hue)} title={name}>
      <Content name={name} hue={hue} />
      {children}
    </span>
  );
}

export function TagChipButton({
  name,
  hue,
  label,
  onClick,
}: {
  name: string;
  hue: number;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`${base} cursor-pointer transition outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-accent`}
      style={tint(hue)}
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      <Content name={name} hue={hue} />
    </button>
  );
}

export function TagChipList({
  tags,
  max = 3,
  onSelect,
  selectLabel,
}: {
  tags: { id: string; name: string; hue: number }[];
  max?: number;
  onSelect?: (id: string) => void;
  selectLabel?: (name: string) => string;
}) {
  if (!tags.length) return null;
  const shown = tags.slice(0, max);
  const hidden = tags.slice(max);
  return (
    <span className="mt-1 flex min-w-0 flex-wrap items-center gap-1">
      {shown.map((tag) =>
        onSelect ? (
          <TagChipButton
            key={tag.id}
            name={tag.name}
            hue={tag.hue}
            label={selectLabel?.(tag.name) ?? tag.name}
            onClick={() => onSelect(tag.id)}
          />
        ) : (
          <TagChip key={tag.id} name={tag.name} hue={tag.hue} />
        ),
      )}
      {hidden.length > 0 && (
        <span
          className="inline-flex h-5.5 items-center rounded-full bg-surface-2 px-1.75 text-[11px] font-semibold text-muted"
          title={hidden.map((tag) => tag.name).join(", ")}
        >
          +{hidden.length}
        </span>
      )}
    </span>
  );
}
