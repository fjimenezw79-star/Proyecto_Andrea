// Meta del día: una sola para toda la tienda; cada quien ve además su aporte.
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { localDay } from "../lib/promos";
import { pending } from "../offline/queue";

export type Goal = {
  sales_cents: number; pieces: number; tickets: number;
  goal_sales_cents: number; goal_pieces: number; goal_clients: number;
  mine: { sales_cents: number; tickets: number };
};

/** Avance de un anillo entre 0 y 1 (meta 0 → 0). */
export function ringProgress(value: number, goal: number): number {
  if (goal <= 0) return 0;
  return Math.max(0, Math.min(1, value / goal));
}

type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void };
const KEY = "ma-goal-celebrated";

/** Confeti solo la primera vez del día que la venta llega al 100% en este dispositivo. */
export function shouldCelebrate(dateKey: string, pct: number, storage: Store): boolean {
  if (pct < 1) return false;
  try {
    if (storage.getItem(KEY) === dateKey) return false;
    storage.setItem(KEY, dateKey);
  } catch {
    return false;
  }
  return true;
}

/** Sin señal: a lo último que dijo el servidor se suman las ventas guardadas hoy en el dispositivo. */
export function withPending(g: Goal, local: { totalCents: number; pieces: number }[]): Goal {
  const cents = local.reduce((s, x) => s + x.totalCents, 0);
  const pieces = local.reduce((s, x) => s + x.pieces, 0);
  return { ...g, sales_cents: g.sales_cents + cents, pieces: g.pieces + pieces, tickets: g.tickets + local.length,
    mine: { sales_cents: g.mine.sales_cents + cents, tickets: g.mine.tickets + local.length } };
}

type SaleJson = { items?: { qty: number }[]; payments?: { amount_cents: number }[] };

/** La meta del día con las ventas pendientes de este dispositivo sumadas (se actualiza cada minuto). */
export function useGoal(userId: number | null) {
  const q = useQuery({ queryKey: ["goal"], queryFn: () => api<Goal>("/api/dashboard/goal"), refetchInterval: 60_000, enabled: userId !== null });
  const [local, setLocal] = useState<{ totalCents: number; pieces: number }[]>([]);
  useEffect(() => {
    if (userId === null) return;
    let alive = true;
    const today = localDay();
    pending(userId)
      .then((items) => {
        if (!alive) return;
        setLocal(items.filter((i) => i.kind === "sale" && i.clientTime.startsWith(today)).map((i) => {
          const j = i.json as SaleJson;
          return { totalCents: (j.payments ?? []).reduce((s, p) => s + p.amount_cents, 0), pieces: (j.items ?? []).reduce((s, it) => s + it.qty, 0) };
        }));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [userId, q.dataUpdatedAt]);
  return q.data ? withPending(q.data, local) : null;
}
