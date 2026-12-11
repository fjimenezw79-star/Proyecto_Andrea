import { useEffect, useState } from "react";
import { api } from "./api";
import { loadCatalog, saveCatalog } from "../offline/cache";
import { CATALOG_SYNC_EVENT } from "../offline/useCatalogSync";
import { fromApi, type ApiPromo, type PromoRule } from "./promos";

/** Promociones vigentes o próximas, desde la copia del catálogo del dispositivo (funciona sin señal). */
export function usePromotions(): PromoRule[] {
  const [list, setList] = useState<PromoRule[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => loadCatalog().then((c) => { if (alive) setList((c?.promotions ?? []).map(fromApi)); }).catch(() => {});
    load();
    window.addEventListener(CATALOG_SYNC_EVENT, load);
    return () => { alive = false; window.removeEventListener(CATALOG_SYNC_EVENT, load); };
  }, []);
  return list;
}

/** Trae ya las promociones vigentes (tras un 409 "promos_changed") y avisa a las pantallas. */
export async function refreshPromotions(): Promise<void> {
  try {
    const d = await api<{ promotions: ApiPromo[] }>("/api/promotions?current=1");
    const c = await loadCatalog();
    if (c) await saveCatalog({ version: c.version, products: c.products, categories: c.categories, promotions: d.promotions });
    window.dispatchEvent(new Event(CATALOG_SYNC_EVENT));
  } catch {
    /* sin señal: se queda la copia */
  }
}
