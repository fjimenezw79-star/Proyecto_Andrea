import { expect, it } from "vitest";
import type { Product } from "../lib/types";
import { suggestFromMatches } from "./suggest";

const p = (id: number, category_id: number, price: number): Product => ({
  id, name: `P${id}`, description: "", category_id, category: "", online: true, active: true, photos: [], stock_total: 1,
  variants: [{ id: id * 10, sku: "", barcode: null, attrs: {}, price_cents: price, stock: 1, hidden: false, active: true }],
});
const products = [p(1, 7, 20000), p(2, 7, 30000), p(3, 9, 90000), p(4, 7, 25000)];

it("sin parecidos no sugiere nada", () => {
  expect(suggestFromMatches([], products)).toBeNull();
});

it("por debajo del umbral no sugiere nada", () => {
  expect(suggestFromMatches([{ productId: 1, score: 0.4 }, { productId: 2, score: 0.59 }], products)).toBeNull();
});

it("toma la categoría más común y la mediana de precios", () => {
  const s = suggestFromMatches([{ productId: 1, score: 0.9 }, { productId: 2, score: 0.8 }, { productId: 3, score: 0.7 }, { productId: 4, score: 0.65 }, { productId: 99, score: 0.95 }], products);
  expect(s).toEqual({ categoryId: 7, minCents: 20000, maxCents: 90000, priceCents: 27500 });
});

it("con un solo parecido usa su precio", () => {
  expect(suggestFromMatches([{ productId: 3, score: 0.61 }], products)).toEqual({ categoryId: 9, minCents: 90000, maxCents: 90000, priceCents: 90000 });
});
