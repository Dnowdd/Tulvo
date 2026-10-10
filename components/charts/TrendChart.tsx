"use client";

import { useId, useRef, useState, type MouseEvent } from "react";
import { Money } from "@/components/ui/Money";
import { smoothPath, type Point } from "@/lib/svg";

interface TrendChartProps {
  data: number[];
  height?: number;
  padY?: number;
}

export function TrendChart({ data, height = 104, padY = 10 }: TrendChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 1000;
  const n = data.length;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const X = (i: number) => (i / (n - 1)) * W;
  const Y = (v: number) => height - padY - ((v - min) / range) * (height - 2 * padY);
  const pts: Point[] = data.map((v, i) => [X(i), Y(v)]);

  const dPath = smoothPath(pts);
  const area = `${dPath} L ${W} ${height} L 0 ${height} Z`;
  const gid = `mfgrad-${useId().replace(/:/g, "")}`;
  const last = pts[n - 1];

  const onMove = (e: MouseEvent) => {
    if (!ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setHover(Math.round(frac * (n - 1)));
  };
  const hx = hover != null ? (hover / (n - 1)) * 100 : 0;
  const hy = hover != null ? Y(data[hover]) : 0;

  return (
    <div
      ref={ref}
      className="relative w-full"
      style={{ height }}
      onMouseMove={onMove}
      onMouseLeave={() => setHover(null)}
    >
      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${W} ${height}`}
        preserveAspectRatio="none"
        className="block overflow-visible"
      >
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: "var(--accent)", stopOpacity: "var(--chart-fill-top)" }} />
            <stop offset="100%" style={{ stopColor: "var(--accent)", stopOpacity: "var(--chart-fill-bot)" }} />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${gid})`} />
        <path
          d={dPath}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {hover == null && (
        <div
          className="absolute left-full size-2.25 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-4 ring-accent-soft"
          style={{ top: last[1] }}
        />
      )}
      {hover != null && (
        <>
          <div
            className="pointer-events-none absolute top-0 w-px bg-accent opacity-40"
            style={{ left: `${hx}%`, height }}
          />
          <div
            className="absolute size-2.75 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] border-accent bg-surface shadow-card"
            style={{ left: `${hx}%`, top: hy }}
          />
          <div
            className="pointer-events-none absolute z-6 -translate-x-1/2 translate-y-[-115%] rounded-[10px] border border-border bg-surface px-2.75 py-1.75 whitespace-nowrap shadow-popover"
            style={{ left: `${hx}%`, top: hy }}
          >
            <Money value={data[hover]} size={14} weight={700} />
          </div>
        </>
      )}
    </div>
  );
}
