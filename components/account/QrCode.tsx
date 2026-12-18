"use client";

import { useMemo } from "react";
import { encode } from "uqr";

export function QrCode({ value, label, size = 184 }: { value: string; label: string; size?: number }) {
  const { path, count } = useMemo(() => {
    const { data } = encode(value, { ecc: "M", border: 0 });
    let d = "";
    data.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark) d += `M${x} ${y}h1v1h-1z`;
      }),
    );
    return { path: d, count: data.length };
  }, [value]);

  return (
    <div className="mf-qr w-fit rounded-2xl bg-(--qr-bg) p-3.5 ring-1 ring-border">
      <svg
        role="img"
        aria-label={label}
        width={size}
        height={size}
        viewBox={`0 0 ${count} ${count}`}
        shapeRendering="crispEdges"
        className="block"
      >
        <path d={path} fill="var(--qr-fg)" />
      </svg>
    </div>
  );
}
