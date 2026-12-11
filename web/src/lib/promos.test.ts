import { describe, expect, it } from "vitest";
import cases from "../../../tests/fixtures/promos_cases.json";
import { applyPromos, type PromoLine, type PromoRule } from "./promos";

type Raw = Record<string, unknown>;
const rule = (p: Raw): PromoRule => ({
  id: p.id as number, name: p.name as string, kind: p.kind as PromoRule["kind"], percent: (p.percent as number | null) ?? null,
  scope: p.scope as PromoRule["scope"], categoryId: (p.category_id as number | null) ?? null, productId: (p.product_id as number | null) ?? null,
  startsOn: p.starts_on as string, endsOn: p.ends_on as string, weekdays: p.weekdays as number, active: p.active as boolean, noReturns: false,
});
const line = (l: Raw): PromoLine => ({ key: l.key as string, productId: l.product_id as number, categoryId: (l.category_id as number | null) ?? null, priceCents: l.price_cents as number, qty: l.qty as number });

describe("applyPromos (misma tabla que el servidor)", () => {
  for (const c of cases as Raw[]) {
    it(c.name as string, () => {
      const got = applyPromos((c.lines as Raw[]).map(line), (c.promos as Raw[]).map(rule), c.day as string);
      const want = (c.expect as Raw[]).map((e) => ({ key: e.key, promotionId: e.promotion_id, promoDiscountCents: e.promo_discount_cents }));
      expect(got).toEqual(want);
    });
  }
});
