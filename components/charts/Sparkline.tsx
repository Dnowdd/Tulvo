"use client";

import { useId } from "react";
import { smoothPath, type Point } from "@/lib/svg";

interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  color?: string;
  strokeWidth?: number;
  fill?: boolean;
}

export function Sparkline({
  data,
  width = 120,
  height = 36,
  color = "var(--accent-fg)",
  strokeWidth = 2,
  fill = false,
}: SparklineProps) {
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const n = data.length;
  const X = (i: number) => (i / (n - 1)) * width;
  const Y = (v: number) => height - 3 - ((v - min) / range) * (height - 6);
  const pts: Point[] = data.map((v, i) => [X(i), Y(v)]);
  const d = smoothPath(pts);
  const gid = `spk-${useId().replace(/:/g, "")}`;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block overflow-visible">
      {fill && (
        <>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.22" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${d} L ${width} ${height} L 0 ${height} Z`} fill={`url(#${gid})`} />
        </>
      )}
      <path d={d} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
