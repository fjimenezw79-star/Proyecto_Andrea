/** Carrito del punto de venta: lógica pura, sin pantallas. Dinero en centavos. */
import { applyPromos, localDay, type PromoHit, type PromoRule } from "./promos";

export type CartLine = {
  variantId: number;
  name: string;
  attrs: Record<string, string>;
  priceCents: number;
  qty: number;
  stock: number;
  discountCents: number;
  photo: string;
  /** Para las promociones por producto o departamento (carritos viejos no lo traen: sin promoción). */
  productId?: number;
  categoryId?: number | null;
};

export type CartClient = { id: string; name: string; points: number; creditCents: number; phone?: string; level?: "Bronce" | "Plata" | "Oro" };
export type Cart = { id: string; lines: CartLine[]; discountCents: number; client?: CartClient; clientId?: string; error?: string };

export type CartAction =
  | { type: "add"; line: CartLine }
  | { type: "setQty"; variantId: number; qty: number }
  | { type: "remove"; variantId: number }
  | { type: "setLineDiscount"; variantId: number; cents: number }
  | { type: "setDiscount"; cents: number }
  | { type: "refreshStock"; stock: Record<number, number> }
  | { type: "setMeta"; meta: Record<number, { productId: number; categoryId: number | null }> }
  | { type: "setClient"; client: CartClient | null }
  | { type: "clear" };

/** UUID v4. En http://192.168… el navegador no ofrece crypto.randomUUID, así que se arma con getRandomValues. */
export function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = new Uint8Array(16);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function empty(): Cart {
  return { id: newId(), lines: [], discountCents: 0 };
}

const STORE = "ma-cart";

/** El carrito sobrevive a cambiar de pantalla o volver a iniciar sesión (mismo id = misma venta). */
export function loadCart(): Cart {
  try {
    const c = JSON.parse(sessionStorage.getItem(STORE) ?? "null");
    if (c && typeof c.id === "string" && Array.isArray(c.lines)) return { id: c.id, lines: c.lines, discountCents: c.discountCents ?? 0, client: c.client, clientId: c.client?.id };
  } catch {
    /* sin almacenamiento */
  }
  return empty();
}

export function saveCart(cart: Cart) {
  try {
    sessionStorage.setItem(STORE, JSON.stringify({ id: cart.id, lines: cart.lines, discountCents: cart.discountCents, client: cart.client }));
  } catch {
    /* sin almacenamiento */
  }
}

const left = (n: number) => `Quedan ${n}.`;

export function cartReducer(cart: Cart, action: CartAction): Cart {
  const base = { ...cart, error: undefined };
  switch (action.type) {
    case "add": {
      const cur = cart.lines.find((l) => l.variantId === action.line.variantId);
      const stock = action.line.stock;
      if (stock <= 0) return { ...base, error: "Este producto está agotado." };
      if (!cur) return { ...base, lines: [...cart.lines, { ...action.line, qty: 1, discountCents: 0 }] };
      if (cur.qty >= stock) return { ...base, lines: cart.lines.map((l) => (l === cur ? { ...l, stock } : l)), error: left(stock) };
      return { ...base, lines: cart.lines.map((l) => (l === cur ? { ...l, stock, qty: l.qty + 1 } : l)) };
    }
    case "setQty": {
      if (action.qty <= 0) return { ...base, lines: cart.lines.filter((l) => l.variantId !== action.variantId) };
      let error: string | undefined;
      const lines = cart.lines.map((l) => {
        if (l.variantId !== action.variantId) return l;
        const qty = Math.min(Math.floor(action.qty), l.stock);
        if (action.qty > l.stock) error = left(l.stock);
        return { ...l, qty, discountCents: Math.min(l.discountCents, l.priceCents * qty) };
      });
      return { ...base, lines, error };
    }
    case "remove":
      return { ...base, lines: cart.lines.filter((l) => l.variantId !== action.variantId) };
    case "setLineDiscount":
      return {
        ...base,
        lines: cart.lines.map((l) => (l.variantId === action.variantId ? { ...l, discountCents: Math.max(0, Math.min(action.cents, l.priceCents * l.qty)) } : l)),
      };
    case "setDiscount":
      return { ...base, discountCents: Math.max(0, action.cents) };
    case "refreshStock":
      return { ...base, lines: cart.lines.map((l) => (l.variantId in action.stock ? { ...l, stock: action.stock[l.variantId] } : l)) };
    case "setMeta":
      return { ...base, lines: cart.lines.map((l) => (l.variantId in action.meta ? { ...l, ...action.meta[l.variantId] } : l)) };
    case "setClient":
      return { ...base, client: action.client ?? undefined, clientId: action.client?.id };
    case "clear":
      return empty();
  }
}

/** Orden: promoción → descuento del renglón (sobre lo que queda) → descuento general. Nunca baja de 0. */
export function totals(cart: Cart, promos: PromoRule[] = [], day: string = localDay()) {
  const subtotal = cart.lines.reduce((s, l) => s + l.priceCents * l.qty, 0);
  const hits: PromoHit[] = promos.length
    ? applyPromos(cart.lines.filter((l) => l.productId !== undefined).map((l) => ({ key: String(l.variantId), productId: l.productId!, categoryId: l.categoryId ?? null, priceCents: l.priceCents, qty: l.qty })), promos, day)
    : [];
  const byKey = new Map(hits.map((h) => [h.key, h.promoDiscountCents]));
  const promo = hits.reduce((s, h) => s + h.promoDiscountCents, 0);
  const lineDisc = cart.lines.reduce((s, l) => s + Math.min(l.discountCents, l.priceCents * l.qty - (byKey.get(String(l.variantId)) ?? 0)), 0);
  const discount = Math.min(subtotal - promo, lineDisc + cart.discountCents);
  return { subtotal, promo, discount, points: 0, total: subtotal - promo - discount, pieces: cart.lines.reduce((s, l) => s + l.qty, 0), hits };
}

/** Promoción de un renglón (o nada). */
export function lineHit(hits: PromoHit[], variantId: number): PromoHit | undefined {
  return hits.find((h) => h.key === String(variantId) && h.promotionId !== null);
}

export function maxDiscountCents(subtotal: number, role: "admin" | "seller", pct = 10): number {
  return role === "admin" ? subtotal : Math.floor((subtotal * pct) / 100);
}

export type Method = "cash" | "card" | "transfer" | "credit";
export type Payment = { method: Method; amountCents: number; receivedCents?: number };

export function validatePayments(total: number, payments: Payment[]): { ok: true; changeCents: number } | { ok: false; message: string } {
  if (total === 0 && payments.length === 0) return { ok: true, changeCents: 0 };
  if (payments.length === 0 || payments.some((p) => !(p.amountCents > 0))) return { ok: false, message: "Agrega la forma de pago." };
  for (const p of payments) {
    if (p.method === "cash" && (p.receivedCents ?? p.amountCents) < p.amountCents)
      return { ok: false, message: "El efectivo recibido es menor que lo que se cobra." };
  }
  if (payments.reduce((s, p) => s + p.amountCents, 0) !== total) return { ok: false, message: "Los pagos no cuadran con el total." };
  const changeCents = payments.filter((p) => p.method === "cash").reduce((s, p) => s + ((p.receivedCents ?? p.amountCents) - p.amountCents), 0);
  return { ok: true, changeCents };
}

/** Lo que espera POST /api/sales. */
export function salePayload(cart: Cart, payments: Payment[], hits: PromoHit[] = []) {
  return {
    id: cart.id,
    items: cart.lines.map((l) => {
      const h = lineHit(hits, l.variantId);
      const pd = h?.promoDiscountCents ?? 0;
      return { variant_id: l.variantId, qty: l.qty, discount_cents: Math.min(l.discountCents, l.priceCents * l.qty - pd), promotion_id: h?.promotionId ?? null, promo_discount_cents: pd };
    }),
    discount_cents: cart.discountCents,
    client_id: cart.clientId ?? null,
    payments: paymentsPayload(payments),
  };
}

export function paymentsPayload(payments: Payment[]) {
  return payments.map((p) => ({ method: p.method, amount_cents: p.amountCents, ...(p.method === "cash" ? { received_cents: p.receivedCents ?? p.amountCents } : {}) }));
}
