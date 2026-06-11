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
      style={{ position: "relative", width: "100%", height }}
      onMouseMove={onMove}
      onMouseLeave={() => setHover(null)}
    >
      <svg width="100%" height={height} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" style={{ display: "block", overflow: "visible" }}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: "var(--accent)", stopOpacity: "var(--chart-fill-top)" }} />
            <stop offset="100%" style={{ stopColor: "var(--accent)", stopOpacity: "var(--chart-fill-bot)" }} />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${gid})`} />
        <path d={dPath} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {hover == null && (
        <div
          style={{
            position: "absolute",
            left: "100%",
            top: last[1],
            transform: "translate(-50%,-50%)",
            width: 9,
            height: 9,
            borderRadius: "50%",
            background: "var(--accent)",
            boxShadow: "0 0 0 4px var(--accent-soft)",
          }}
        />
      )}
      {hover != null && (
        <>
          <div className="mf-guide" style={{ left: `${hx}%`, height }} />
          <div
            style={{
              position: "absolute",
              left: `${hx}%`,
              top: hy,
              transform: "translate(-50%,-50%)",
              width: 11,
              height: 11,
              borderRadius: "50%",
              background: "var(--surface)",
              border: "2.5px solid var(--accent)",
              boxShadow: "var(--shadow)",
            }}
          />
          <div className="mf-tip" style={{ left: `${hx}%`, top: hy }}>
            <Money value={data[hover]} size={14} weight={700} />
          </div>
        </>
      )}
    </div>
  );
}
