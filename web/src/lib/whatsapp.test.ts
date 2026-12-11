import { describe, expect, it } from "vitest";
import { fillTemplate, waLink } from "./whatsapp";

describe("WhatsApp de cumpleaños", () => {
  it("arma el enlace con lada de México", () => {
    expect(waLink("473 123-4567", "Hola")).toBe("https://wa.me/524731234567?text=Hola");
    expect(waLink("(473) 123 45 67", "¡Feliz día!")).toBe(`https://wa.me/524731234567?text=${encodeURIComponent("¡Feliz día!")}`);
  });
  it("no duplica el 52 y corrige el 521 antiguo", () => {
    expect(waLink("+52 473 123 4567", "x")).toBe("https://wa.me/524731234567?text=x");
    expect(waLink("5214731234567", "x")).toBe("https://wa.me/524731234567?text=x");
  });
  it("sin un teléfono válido no hay enlace", () => {
    expect(waLink("12345678", "x")).toBeNull();
    expect(waLink("", "x")).toBeNull();
  });
  it("llena la plantilla", () => {
    expect(fillTemplate("¡Feliz cumpleaños, {nombre}! En {negocio} tienes {puntos} puntos. {nombre}", { nombre: "Ana", puntos: 120, negocio: "Modas Andrea" }))
      .toBe("¡Feliz cumpleaños, Ana! En Modas Andrea tienes 120 puntos. Ana");
  });
});
