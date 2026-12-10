import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { Sparkline, sparkPath } from "./Sparkline";

it("la línea sube cuando suben los valores", () => {
  const d = sparkPath([1, 2, 3], 100, 40);
  const ys = [...d.matchAll(/[ML]([\d.]+),([\d.]+)/g)].map((m) => Number(m[2]));
  expect(ys[0]).toBeGreaterThan(ys[2]);
});

it("con valores iguales (o sin ventas) dibuja una línea plana a media altura", () => {
  const d = sparkPath([0, 0, 0, 0], 100, 40);
  const ys = [...d.matchAll(/[ML]([\d.]+),([\d.]+)/g)].map((m) => Number(m[2]));
  expect(new Set(ys).size).toBe(1);
  expect(ys[0]).toBe(20);
});

it("se dibuja como imagen decorativa sin texto", () => {
  const { container } = render(<Sparkline values={[3, 1, 4]} />);
  const svg = container.querySelector("svg")!;
  expect(svg.getAttribute("aria-hidden")).toBe("true");
  expect(container.querySelectorAll("path").length).toBe(2);
});
