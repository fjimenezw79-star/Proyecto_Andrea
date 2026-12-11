// Temporadas: cambian el tono del sistema y de la tienda (gemela de server/services/season.py).
export type Season = "" | "clases" | "muertos" | "navidad";
export type SeasonMode = "auto" | "off" | "clases" | "muertos" | "navidad";
export type SeasonDates = Record<"clases" | "muertos" | "navidad", [string, string]>;

export const SEASONS = ["clases", "muertos", "navidad"] as const;
export const SEASON_LABEL: Record<Exclude<Season, "">, string> = { clases: "Regreso a clases", muertos: "Día de Muertos", navidad: "Navidad" };
export const DEFAULT_SEASON_DATES: SeasonDates = { clases: ["08-01", "08-31"], muertos: ["10-28", "11-02"], navidad: ["12-01", "12-31"] };

const inside = (md: string, a: string, b: string) => (a <= b ? md >= a && md <= b : md >= a || md <= b);

/** `day` es AAAA-MM-DD (fecha local). */
export function seasonFor(day: string, mode: SeasonMode, dates: SeasonDates = DEFAULT_SEASON_DATES): Season {
  if (mode === "off") return "";
  if (mode !== "auto") return mode;
  const md = day.slice(5, 10);
  return SEASONS.find((s) => inside(md, dates[s][0], dates[s][1])) ?? "";
}
