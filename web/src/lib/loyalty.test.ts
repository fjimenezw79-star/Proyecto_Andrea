import { describe, expect, it } from "vitest";
import { equivalenceText, levelProgress, maxRedeem } from "./loyalty";

describe("clientes frecuentes", () => {
  it("equivalencia en palabras con los valores sugeridos", () => {
    expect(equivalenceText({ points_per_pesos: 10, point_value_cents: 10 })).toBe(
      "Por cada $100 de compra el cliente gana 10 puntos, que valen $1.00 (1% de regreso)",
    );
  });
  it("equivalencia con otros valores", () => {
    expect(equivalenceText({ points_per_pesos: 20, point_value_cents: 50 })).toBe(
      "Por cada $100 de compra el cliente gana 5 puntos, que valen $2.50 (2.5% de regreso)",
    );
    expect(equivalenceText({ points_per_pesos: 200, point_value_cents: 100 })).toBe(
      "Por cada $200 de compra el cliente gana 1 punto, que vale $1.00 (0.5% de regreso)",
    );
  });
  it("máximo de puntos a canjear: no pasa del saldo, del total ni baja del mínimo", () => {
    expect(maxRedeem({ balance: 600, value: 10, min: 100, due: 30000 })).toBe(600);
    expect(maxRedeem({ balance: 600, value: 10, min: 100, due: 3000 })).toBe(300);
    expect(maxRedeem({ balance: 90, value: 10, min: 100, due: 30000 })).toBe(0);
    expect(maxRedeem({ balance: 600, value: 10, min: 100, due: 500 })).toBe(0);
  });
  it("avance al siguiente nivel", () => {
    const cfg = { level_silver_cents: 300000, level_gold_cents: 800000 };
    expect(levelProgress(100000, cfg)).toEqual({ level: "Bronce", next: "Plata", missingCents: 200000, pct: 33 });
    expect(levelProgress(500000, cfg)).toEqual({ level: "Plata", next: "Oro", missingCents: 300000, pct: 40 });
    expect(levelProgress(900000, cfg)).toEqual({ level: "Oro", next: null, missingCents: 0, pct: 100 });
  });
});
