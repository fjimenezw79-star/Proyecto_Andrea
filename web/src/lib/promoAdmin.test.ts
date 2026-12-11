import { describe, expect, it } from "vitest";
import { fromApi, promoState, WEEKDAYS, type ApiPromo } from "./promos";

const api: ApiPromo = { id: 3, name: "Navidad", kind: "percent", percent: 20, scope: "category", category_id: 4, product_id: null,
  starts_on: "2026-12-01", ends_on: "2026-12-24", weekdays: 127, active: true, no_returns: false };

describe("promos admin", () => {
  it("convierte la respuesta del servidor a PromoRule", () => {
    expect(fromApi(api)).toEqual({ id: 3, name: "Navidad", kind: "percent", percent: 20, scope: "category", categoryId: 4, productId: null,
      startsOn: "2026-12-01", endsOn: "2026-12-24", weekdays: 127, active: true, noReturns: false });
  });
  it("estado según la fecha", () => {
    const p = fromApi(api);
    expect(promoState(p, "2026-12-11")).toBe("Activa hoy");
    expect(promoState(p, "2026-11-30")).toBe("Programada");
    expect(promoState(p, "2026-12-25")).toBe("Terminó");
    expect(promoState({ ...p, active: false }, "2026-12-11")).toBe("Pausada");
    // dentro de fechas pero hoy no es uno de sus días (solo lunes; 2026-12-11 es viernes)
    expect(promoState({ ...p, weekdays: 1 }, "2026-12-11")).toBe("Hoy no aplica");
  });
  it("días de la semana empiezan en lunes", () => {
    expect(WEEKDAYS.map((d) => d.bit)).toEqual([1, 2, 4, 8, 16, 32, 64]);
    expect(WEEKDAYS[0].short).toBe("L");
  });
});
