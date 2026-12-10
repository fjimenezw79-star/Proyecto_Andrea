import { expect, it, vi } from "vitest";
import { createScanDetector } from "./scanner";

function feed(handle: (e: KeyboardEvent) => boolean, keys: string[], gapMs: number, start = 1000) {
  let t = start;
  const results: boolean[] = [];
  for (const k of keys) {
    vi.setSystemTime(t);
    results.push(handle(new KeyboardEvent("keydown", { key: k })));
    t += gapMs;
  }
  return results;
}

it("el lector USB se detecta por rapidez y Enter", () => {
  vi.useFakeTimers();
  const onScan = vi.fn();
  const d = createScanDetector(onScan);
  feed(d.handleKey, [..."MA000002", "Enter"], 10);
  expect(onScan).toHaveBeenCalledWith("MA000002");
  vi.useRealTimers();
});

it("el tecleo de una persona no dispara", () => {
  vi.useFakeTimers();
  const onScan = vi.fn();
  const d = createScanDetector(onScan);
  feed(d.handleKey, [..."MA000002", "Enter"], 150);
  expect(onScan).not.toHaveBeenCalled();
  vi.useRealTimers();
});

it("códigos de menos de 4 caracteres no cuentan", () => {
  vi.useFakeTimers();
  const onScan = vi.fn();
  const d = createScanDetector(onScan);
  feed(d.handleKey, [..."AB1", "Enter"], 5);
  expect(onScan).not.toHaveBeenCalled();
  vi.useRealTimers();
});

function feedGaps(handle: (e: KeyboardEvent) => boolean, keys: string[], gaps: number[], start = 1000) {
  let t = start;
  keys.forEach((k, i) => {
    vi.setSystemTime(t);
    handle(new KeyboardEvent("keydown", { key: k }));
    t += gaps[i] ?? gaps[gaps.length - 1];
  });
}

it("una tecla retrasada por la pantalla no impide detectar el lector", () => {
  vi.useFakeTimers();
  const onScan = vi.fn();
  const d = createScanDetector(onScan);
  // 8 caracteres a 10 ms, pero la pantalla retrasa una tecla 120 ms (pasa en tablets lentas al abrir Vender)
  feedGaps(d.handleKey, [..."MA000003", "Enter"], [10, 10, 10, 120, 10, 10, 10, 10]);
  expect(onScan).toHaveBeenCalledWith("MA000003");
  vi.useRealTimers();
});

it("una persona que teclea rápido (90 ms por tecla) no dispara", () => {
  vi.useFakeTimers();
  const onScan = vi.fn();
  const d = createScanDetector(onScan);
  feed(d.handleKey, [..."MA000002", "Enter"], 90);
  expect(onScan).not.toHaveBeenCalled();
  vi.useRealTimers();
});

it("una pausa larga reinicia lo leído", () => {
  vi.useFakeTimers();
  const onScan = vi.fn();
  const d = createScanDetector(onScan);
  feedGaps(d.handleKey, [..."XY", ..."MA000002", "Enter"], [10, 600, 10]);
  expect(onScan).toHaveBeenCalledWith("MA000002");
  vi.useRealTimers();
});
