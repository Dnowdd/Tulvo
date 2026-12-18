"use client";

import { useId, useRef, useState, type MouseEvent } from "react";
import { motion } from "motion/react";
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
            <stop offset="0%" style={{ stopColor: "var(--accent-fg)", stopOpacity: "var(--chart-fill-top)" }} />
            <stop offset="100%" style={{ stopColor: "var(--accent-fg)", stopOpacity: "var(--chart-fill-bot)" }} />
          </linearGradient>
        </defs>
        <motion.path
          d={area}
          fill={`url(#${gid})`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.5 }}
        />
        <motion.path
          d={dPath}
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.3, ease: [0.65, 0, 0.35, 1] }}
          fill="none"
          stroke="var(--accent-fg)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {hover == null && (
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 1.2, type: "spring", stiffness: 500, damping: 20 }}
          className="absolute left-full size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-4 ring-accent-soft"
          style={{ top: last[1], x: "-50%", y: "-50%" }}
        >
          <span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-60" />
        </motion.div>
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
            className="pointer-events-none absolute z-6 -translate-x-1/2 translate-y-[-120%] rounded-full bg-ink px-3 py-1.5 whitespace-nowrap text-ink-text shadow-popover"
            style={{ left: `${hx}%`, top: hy }}
          >
            <Money value={data[hover]} size={13} weight={650} color="var(--ink-text)" animate={false} />
          </div>
        </>
      )}
    </div>
  );
}
