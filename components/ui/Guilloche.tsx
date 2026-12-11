function rosette(cx: number, cy: number, radius: number, amp: number, lobes: number, phase: number) {
  const steps = 360;
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const r = radius + amp * Math.sin(lobes * t + phase);
    const x = cx + r * Math.cos(t);
    const y = cy + r * Math.sin(t);
    d += `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d + "Z";
}

const RINGS = Array.from({ length: 14 }, (_, i) => rosette(260, 200, 70 + i * 9, 14 + (i % 3) * 3, 18, i * 0.45));
const WAVES = Array.from({ length: 9 }, (_, i) => {
  let d = "";
  for (let x = 0; x <= 560; x += 8) {
    const y = 330 + i * 7 + Math.sin(x / 26 + i * 0.6) * 9;
    d += `${x === 0 ? "M" : "L"}${x} ${y.toFixed(1)}`;
  }
  return d;
});

export function Guilloche() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 520 420"
      preserveAspectRatio="xMaxYMin slice"
      className="pointer-events-none absolute inset-y-0 right-0 h-full w-[min(560px,90%)] text-white opacity-[0.17]"
    >
      <g fill="none" stroke="currentColor" strokeWidth="0.7">
        <g className="origin-[260px_200px] motion-safe:animate-[spin_120s_linear_infinite]">
          {RINGS.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>
        {WAVES.map((d, i) => (
          <path key={`w${i}`} d={d} />
        ))}
      </g>
    </svg>
  );
}
