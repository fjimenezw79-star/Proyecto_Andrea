// Alta con foto: sugerencias de categoría y precio a partir de los productos parecidos que ya vendemos.
import type { Product } from "../lib/types";

export type Suggestion = { categoryId: number | null; minCents: number; maxCents: number; priceCents: number };

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

export function suggestFromMatches(matches: { productId: number; score: number }[], products: Product[], minScore = 0.6): Suggestion | null {
  const byId = new Map(products.map((p) => [p.id, p]));
  const close = matches.filter((m) => m.score >= minScore).map((m) => byId.get(m.productId)).filter((p): p is Product => !!p);
  if (!close.length) return null;
  const count = new Map<number, number>();
  for (const p of close) count.set(p.category_id, (count.get(p.category_id) ?? 0) + 1);
  // empate: gana la categoría del parecido con mejor puntaje (ya vienen en orden)
  const categoryId = close.map((p) => p.category_id).reduce((best, c) => ((count.get(c) ?? 0) > (count.get(best) ?? 0) ? c : best), close[0].category_id);
  const prices = close.map((p) => p.variants[0]?.price_cents).filter((x): x is number => typeof x === "number" && x > 0);
  if (!prices.length) return { categoryId, minCents: 0, maxCents: 0, priceCents: 0 };
  return { categoryId, minCents: Math.min(...prices), maxCents: Math.max(...prices), priceCents: median(prices) };
}
