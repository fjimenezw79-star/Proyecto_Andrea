import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { api } from "./api";
import { localDay } from "./promos";
import { DEFAULT_SEASON_DATES, seasonFor, type Season, type SeasonDates, type SeasonMode } from "./season";

type SeasonInfo = { season: Season; decor: boolean; mode: SeasonMode; dates: SeasonDates };
const KEY = "ma-season";

function cached(): SeasonInfo | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null") as SeasonInfo | null;
    // sin señal: se recalcula con la fecha de hoy y las reglas guardadas
    return v ? { ...v, season: seasonFor(localDay(), v.mode, v.dates) } : null;
  } catch {
    return null;
  }
}

/** Temporada de hoy (pública: también en la pantalla de entrada). Sin señal usa la última regla guardada. */
export function useSeason(): SeasonInfo {
  const q = useQuery({
    queryKey: ["season"],
    queryFn: async () => {
      try {
        const d = await api<SeasonInfo>("/api/season");
        try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* almacenamiento lleno o bloqueado */ }
        return d;
      } catch {
        return cached() ?? { season: seasonFor(localDay(), "auto"), decor: true, mode: "auto" as const, dates: DEFAULT_SEASON_DATES };
      }
    },
    staleTime: 30 * 60_000,
    initialData: cached() ?? undefined,
    initialDataUpdatedAt: 0, // la copia guardada se muestra al instante, pero se vuelve a pedir al servidor
  });
  return q.data ?? { season: "", decor: false, mode: "auto", dates: DEFAULT_SEASON_DATES };
}

/** Pone data-season en <html> para que el CSS cambie de tono. */
export function SeasonSync() {
  const { season } = useSeason();
  useEffect(() => {
    const el = document.documentElement;
    if (season) el.dataset.season = season;
    else delete el.dataset.season;
  }, [season]);
  return null;
}
