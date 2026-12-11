export type Point = [number, number];

function tangents(pts: Point[]): number[] {
  const n = pts.length;
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0];
    slopes.push(dx === 0 ? 0 : (pts[i + 1][1] - pts[i][1]) / dx);
  }
  const t: number[] = [slopes[0]];
  for (let i = 1; i < n - 1; i++) {
    const m0 = slopes[i - 1];
    const m1 = slopes[i];
    if (m0 * m1 <= 0) {
      t.push(0);
      continue;
    }
    const dx0 = pts[i][0] - pts[i - 1][0];
    const dx1 = pts[i + 1][0] - pts[i][0];
    t.push((3 * (dx0 + dx1)) / ((2 * dx1 + dx0) / m0 + (dx1 + 2 * dx0) / m1));
  }
  t.push(slopes[n - 2]);
  return t;
}

export function smoothPath(pts: Point[]): string {
  if (pts.length < 2) return "";
  const t = tangents(pts);
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const h = (x1 - x0) / 3;
    d += ` C ${(x0 + h).toFixed(1)} ${(y0 + t[i] * h).toFixed(2)}, ${(x1 - h).toFixed(1)} ${(y1 - t[i + 1] * h).toFixed(2)}, ${x1.toFixed(1)} ${y1.toFixed(2)}`;
  }
  return d;
}
