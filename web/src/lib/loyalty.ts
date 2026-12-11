// Clientes frecuentes: equivalencia de puntos, canje y niveles (la misma regla que el servidor).
import { formatMoney } from "./money";

export type LoyaltyConfig = {
  points_per_pesos: number;
  point_value_cents: number;
  points_min_redeem: number;
  level_silver_cents: number;
  level_gold_cents: number;
};
export type Level = "Bronce" | "Plata" | "Oro";

const pct = (n: number) => `${Math.round(n * 100) / 100}`;

/** "Por cada $100 de compra el cliente gana 10 puntos, que valen $1.00 (1% de regreso)". */
export function equivalenceText(s: Pick<LoyaltyConfig, "points_per_pesos" | "point_value_cents">): string {
  const base = Math.max(100, s.points_per_pesos);
  const pts = Math.floor(base / s.points_per_pesos);
  const worth = pts * s.point_value_cents;
  const one = pts === 1;
  return `Por cada $${base.toLocaleString("es-MX")} de compra el cliente gana ${pts} ${one ? "punto" : "puntos"}, que ${one ? "vale" : "valen"} ${formatMoney(worth)} (${pct((worth / (base * 100)) * 100)}% de regreso)`;
}

/** Puntos que se pueden canjear: no más que su saldo ni que lo que falta pagar; 0 si no llega al mínimo. */
export function maxRedeem({ balance, value, min, due }: { balance: number; value: number; min: number; due: number }): number {
  const n = Math.min(balance, Math.floor(due / value));
  return n >= min && n > 0 ? n : 0;
}

export function levelProgress(spent: number, cfg: Pick<LoyaltyConfig, "level_silver_cents" | "level_gold_cents">) {
  if (spent >= cfg.level_gold_cents) return { level: "Oro" as Level, next: null, missingCents: 0, pct: 100 };
  if (spent >= cfg.level_silver_cents) {
    const span = cfg.level_gold_cents - cfg.level_silver_cents;
    return { level: "Plata" as Level, next: "Oro" as Level, missingCents: cfg.level_gold_cents - spent, pct: span > 0 ? Math.floor(((spent - cfg.level_silver_cents) * 100) / span) : 100 };
  }
  const s = cfg.level_silver_cents;
  return { level: "Bronce" as Level, next: "Plata" as Level, missingCents: s - spent, pct: s > 0 ? Math.floor((spent * 100) / s) : 100 };
}
