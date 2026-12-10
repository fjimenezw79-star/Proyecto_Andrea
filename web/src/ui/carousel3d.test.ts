import { expect, it } from "vitest";
import { easeOutCubic, stackTransform, PILA } from "./carousel3d";

const depth = (t: string) => Number(/translate3d\([^,]+,[^,]+,\s*(-?[\d.]+)px\)/.exec(t)![1]);

it("la foto del centro queda al frente, opaca y arriba de todas", () => {
  const s = stackTransform(0, 300);
  expect(s.opacity).toBe(1);
  expect(depth(s.transform)).toBe(0);
  expect(s.zIndex).toBe(100);
});

it("la siguiente espera apilada atrás, 260 px de profundidad, y se ve más tenue", () => {
  const s = stackTransform(1, 300);
  expect(PILA.depth).toBe(260);
  expect(depth(s.transform)).toBe(-260);
  expect(s.opacity).toBeLessThan(1);
  expect(s.zIndex).toBeLessThan(100);
});

it("a medio camino emerge: está entre el fondo y el frente", () => {
  const d = depth(stackTransform(0.5, 300).transform);
  expect(d).toBeLessThan(0);
  expect(d).toBeGreaterThan(-260);
});

it("la pila tiene tope de 3 niveles: la 5ª se ve igual de lejos que la 3ª", () => {
  const a = stackTransform(3, 300), b = stackTransform(5, 300);
  expect(depth(b.transform)).toBe(depth(a.transform));
  expect(b.opacity).toBe(a.opacity);
});

it("la anterior sale hacia la izquierda y se desvanece", () => {
  const s = stackTransform(-0.6, 300);
  expect(s.opacity).toBeLessThan(1);
  expect(/rotateY\((-?[\d.]+)deg\)/.exec(s.transform)![1].startsWith("-")).toBe(true);
});

it("la curva de avance termina suave en 1", () => {
  expect(easeOutCubic(0)).toBe(0);
  expect(easeOutCubic(1)).toBe(1);
  expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
});
