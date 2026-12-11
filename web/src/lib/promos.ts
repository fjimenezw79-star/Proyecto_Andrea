// Promociones automáticas: cálculo puro, idéntico a server/services/promos.py (misma tabla de pruebas).
export type PromoRule = {
  id: number; name: string; kind: "percent" | "two_for_one"; percent: number | null;
  scope: "all" | "category" | "product"; categoryId: number | null; productId: number | null;
  startsOn: string; endsOn: string; weekdays: number; active: boolean; noReturns: boolean;
};
export type PromoLine = { key: string; productId: number; categoryId: number | null; priceCents: number; qty: number };
export type PromoHit = { key: string; promotionId: number | null; promoDiscountCents: number };

/** Día de la semana con lunes = 0, como Python. `day` es AAAA-MM-DD local. */
function weekday(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return (new Date(y, m - 1, d).getDay() + 6) % 7;
}

export function activeOn(p: PromoRule, day: string): boolean {
  if (!p.active || day < p.startsOn || day > p.endsOn) return false;
  return ((p.weekdays >> weekday(day)) & 1) === 1;
}

function covers(p: PromoRule, l: PromoLine): boolean {
  if (p.scope === "all") return true;
  if (p.scope === "category") return l.categoryId !== null && l.categoryId === p.categoryId;
  return l.productId === p.productId;
}

export function discountFor(p: PromoRule, l: PromoLine): number {
  if (p.kind === "two_for_one") return Math.floor(l.qty / 2) * l.priceCents;
  return Math.floor((l.priceCents * l.qty * (p.percent ?? 0)) / 100);
}

/** Una promoción por renglón: la de mayor descuento; empate → la de id menor. */
export function applyPromos(lines: PromoLine[], promos: PromoRule[], day: string): PromoHit[] {
  const live = promos.filter((p) => activeOn(p, day)).sort((a, b) => a.id - b.id);
  return lines.map((l) => {
    let best: PromoRule | null = null;
    let bestD = 0;
    for (const p of live) {
      if (!covers(p, l)) continue;
      const d = discountFor(p, l);
      if (d > bestD) { best = p; bestD = d; }
    }
    return { key: l.key, promotionId: best ? best.id : null, promoDiscountCents: bestD };
  });
}

/** Fecha local AAAA-MM-DD (nunca toISOString, que es UTC). */
export function localDay(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
