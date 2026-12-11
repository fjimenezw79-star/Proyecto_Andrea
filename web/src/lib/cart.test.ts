import { describe, expect, it } from "vitest";
import { cartReducer, empty, maxDiscountCents, salePayload, totals, validatePayments, type CartLine } from "./cart";

const L = (over: Partial<CartLine> = {}): CartLine => ({
  variantId: 1, name: "Mario Bros", attrs: {}, priceCents: 35000, qty: 1, stock: 3, discountCents: 0, photo: "", ...over,
});

describe("carrito", () => {
  it("agrega y suma cantidad del mismo producto", () => {
    let c = cartReducer(empty(), { type: "add", line: L() });
    c = cartReducer(c, { type: "add", line: L() });
    expect(c.lines).toHaveLength(1);
    expect(c.lines[0].qty).toBe(2);
    expect(c.error).toBeUndefined();
  });

  it("no deja pasar del stock", () => {
    const c = cartReducer(empty(), { type: "add", line: L({ stock: 1 }) });
    const r = cartReducer(c, { type: "add", line: L({ stock: 1 }) });
    expect(r.lines[0].qty).toBe(1);
    expect(r.error).toBe("Quedan 1.");
  });

  it("agotado no entra al carrito", () => {
    const r = cartReducer(empty(), { type: "add", line: L({ stock: 0 }) });
    expect(r.lines).toHaveLength(0);
    expect(r.error).toBe("Este producto está agotado.");
  });

  it("setQty respeta límites y 0 quita el renglón", () => {
    let c = cartReducer(empty(), { type: "add", line: L({ stock: 3 }) });
    c = cartReducer(c, { type: "setQty", variantId: 1, qty: 5 });
    expect(c.lines[0].qty).toBe(3);
    expect(c.error).toBe("Quedan 3.");
    c = cartReducer(c, { type: "setQty", variantId: 1, qty: 0 });
    expect(c.lines).toHaveLength(0);
  });

  it("totales con descuentos", () => {
    let c = cartReducer(empty(), { type: "add", line: L({ variantId: 2, name: "Botella", priceCents: 19000, stock: 4 }) });
    c = cartReducer(c, { type: "setQty", variantId: 2, qty: 2 });
    c = cartReducer(c, { type: "add", line: L() });
    c = cartReducer(c, { type: "setLineDiscount", variantId: 1, cents: 2000 });
    c = cartReducer(c, { type: "setDiscount", cents: 1000 });
    expect(totals(c)).toMatchObject({ subtotal: 73000, promo: 0, discount: 3000, total: 70000, pieces: 3 });
  });

  it("clear genera id nuevo y vacía", () => {
    const a = cartReducer(empty(), { type: "add", line: L() });
    const b = cartReducer(a, { type: "clear" });
    expect(b.id).not.toBe(a.id);
    expect(b.lines).toEqual([]);
  });

  it("el id se conserva mientras se edita el carrito", () => {
    const a = empty();
    expect(cartReducer(a, { type: "add", line: L() }).id).toBe(a.id);
  });
});

describe("descuentos y pagos", () => {
  it("tope de descuento de vendedor 10 %", () => {
    expect(maxDiscountCents(35000, "seller")).toBe(3500);
    expect(maxDiscountCents(35000, "admin")).toBe(35000);
  });

  it("pago mixto debe cuadrar", () => {
    expect(validatePayments(73000, [{ method: "card", amountCents: 20000 }, { method: "cash", amountCents: 10000, receivedCents: 10000 }]))
      .toEqual({ ok: false, message: "Los pagos no cuadran con el total." });
  });

  it("cambio en efectivo", () => {
    expect(validatePayments(73000, [{ method: "cash", amountCents: 73000, receivedCents: 100000 }])).toEqual({ ok: true, changeCents: 27000 });
  });

  it("efectivo insuficiente", () => {
    expect(validatePayments(73000, [{ method: "cash", amountCents: 73000, receivedCents: 50000 }]))
      .toEqual({ ok: false, message: "El efectivo recibido es menor que lo que se cobra." });
  });

  it("total cero no necesita pago", () => {
    expect(validatePayments(0, [])).toEqual({ ok: true, changeCents: 0 });
  });
});

describe("promociones en el carrito", () => {
  it("setMeta completa producto y departamento de carritos guardados antes", () => {
    const c = cartReducer({ id: "x", lines: [L()], discountCents: 0 }, { type: "setMeta", meta: { 1: { productId: 9, categoryId: 4 } } });
    expect(c.lines[0]).toMatchObject({ productId: 9, categoryId: 4 });
  });

  const rule = { id: 7, name: "Regreso a clases", kind: "percent" as const, percent: 15, scope: "category" as const, categoryId: 4, productId: null,
    startsOn: "2026-08-01", endsOn: "2026-08-31", weekdays: 127, active: true, noReturns: false };
  const mochila = { variantId: 1, productId: 10, categoryId: 4, name: "Mochila", attrs: {}, priceCents: 38900, qty: 1, stock: 5, discountCents: 0, photo: "" };

  it("totals aplica la promoción del día", () => {
    const t = totals({ id: "x", lines: [mochila], discountCents: 0 }, [rule], "2026-08-10");
    expect(t).toMatchObject({ subtotal: 38900, promo: 5835, discount: 0, points: 0, total: 33065, pieces: 1 });
    expect(t.hits).toEqual([{ key: "1", promotionId: 7, promoDiscountCents: 5835 }]);
    expect(totals({ id: "x", lines: [mochila], discountCents: 0 }, [rule], "2026-09-01").promo).toBe(0);
  });

  it("el descuento manual va después de la promoción y no pasa de lo que queda", () => {
    const t = totals({ id: "x", lines: [{ ...mochila, discountCents: 40000 }], discountCents: 1000 }, [rule], "2026-08-10");
    expect(t.promo).toBe(5835);
    expect(t.total).toBe(0);
    const u = totals({ id: "x", lines: [{ ...mochila, discountCents: 1065 }], discountCents: 0 }, [rule], "2026-08-10");
    expect(u.discount).toBe(1065);
    expect(u.total).toBe(32000);
  });

  it("sin promociones el carrito funciona igual que antes", () => {
    const t = totals({ id: "x", lines: [{ ...mochila, productId: undefined, categoryId: undefined }], discountCents: 900 });
    expect(t).toMatchObject({ subtotal: 38900, promo: 0, discount: 900, total: 38000 });
  });

  it("salePayload manda la promoción de cada renglón", () => {
    const cart = { id: "x", lines: [mochila], discountCents: 0 };
    const t = totals(cart, [rule], "2026-08-10");
    const body = salePayload(cart, [{ method: "card", amountCents: 33065 }], t.hits);
    expect(body.items).toEqual([{ variant_id: 1, qty: 1, discount_cents: 0, promotion_id: 7, promo_discount_cents: 5835 }]);
  });
});
