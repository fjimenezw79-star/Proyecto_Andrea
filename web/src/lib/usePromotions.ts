import { useEffect, useState } from "react";
import { loadCatalog } from "../offline/cache";
import { CATALOG_SYNC_EVENT } from "../offline/useCatalogSync";
import { fromApi, type PromoRule } from "./promos";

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
