export type Trend = { pct: number; dir: "up" | "down" | "flat" };

/** Cambio contra el periodo anterior. Sin ventas en el periodo anterior no hay porcentaje (se muestra "—"). */
export function trend(current: number, previous: number): Trend | null {
  if (!previous) return null;
  const pct = Math.round(((current - previous) / Math.abs(previous)) * 100);
  return { pct, dir: pct > 0 ? "up" : pct < 0 ? "down" : "flat" };
}
