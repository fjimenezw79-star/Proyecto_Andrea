import { expect, it } from "vitest";
import { DEFAULT_SEASON_DATES, seasonFor } from "./season";

const d = DEFAULT_SEASON_DATES;

it("respeta los bordes de cada temporada", () => {
  expect(seasonFor("2026-07-31", "auto", d)).toBe("");
  expect(seasonFor("2026-08-01", "auto", d)).toBe("clases");
  expect(seasonFor("2026-08-31", "auto", d)).toBe("clases");
  expect(seasonFor("2026-10-28", "auto", d)).toBe("muertos");
  expect(seasonFor("2026-11-02", "auto", d)).toBe("muertos");
  expect(seasonFor("2026-11-03", "auto", d)).toBe("");
  expect(seasonFor("2026-12-31", "auto", d)).toBe("navidad");
});

it("apagado deja el azul y un modo fijo gana sobre la fecha", () => {
  expect(seasonFor("2026-08-10", "off", d)).toBe("");
  expect(seasonFor("2026-03-10", "muertos", d)).toBe("muertos");
});

it("un rango que cruza el año nuevo también funciona", () => {
  expect(seasonFor("2027-01-03", "auto", { ...d, navidad: ["12-01", "01-06"] })).toBe("navidad");
});
