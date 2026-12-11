import { describe, expect, it } from "vitest";
import { ringProgress, shouldCelebrate, withPending } from "./goal";

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe("meta del día", () => {
  it("avance del anillo entre 0 y 1", () => {
    expect(ringProgress(300000, 600000)).toBe(0.5);
    expect(ringProgress(900000, 600000)).toBe(1);
    expect(ringProgress(-100, 600000)).toBe(0);
    expect(ringProgress(5, 0)).toBe(0);
  });
  it("festeja una sola vez por día en este dispositivo", () => {
    const s = memory();
    expect(shouldCelebrate("2026-12-11", 0.9, s)).toBe(false);
    expect(shouldCelebrate("2026-12-11", 1, s)).toBe(true);
    expect(shouldCelebrate("2026-12-11", 1.2, s)).toBe(false);
    expect(shouldCelebrate("2026-12-12", 1, s)).toBe(true);
  });
  it("sin señal suma las ventas locales pendientes de hoy", () => {
    const g = { sales_cents: 10000, pieces: 2, tickets: 1, goal_sales_cents: 600000, goal_pieces: 25, goal_clients: 12, mine: { sales_cents: 10000, tickets: 1 } };
    expect(withPending(g, [{ totalCents: 5000, pieces: 3 }])).toEqual({ ...g, sales_cents: 15000, pieces: 5, tickets: 2, mine: { sales_cents: 15000, tickets: 2 } });
  });
});
