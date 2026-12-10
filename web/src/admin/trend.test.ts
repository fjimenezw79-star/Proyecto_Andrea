import { expect, it } from "vitest";
import { trend } from "./trend";

it("sube: porcentaje positivo redondeado", () => {
  expect(trend(11800, 10000)).toEqual({ pct: 18, dir: "up" });
});
it("baja: porcentaje negativo", () => {
  expect(trend(5000, 10000)).toEqual({ pct: -50, dir: "down" });
});
it("igual: sin cambio", () => {
  expect(trend(10000, 10000)).toEqual({ pct: 0, dir: "flat" });
});
it("sin periodo anterior no hay porcentaje", () => {
  expect(trend(5000, 0)).toBeNull();
});
