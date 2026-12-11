import { useQuery } from "@tanstack/react-query";
import { Camera, Loader2, Sparkles } from "lucide-react";
import { useState } from "react";
import { api, ApiError } from "../lib/api";
import { compressImage } from "../lib/images";
import { formatMoney } from "../lib/money";
import { productsById, toDataUrl } from "../scan/ScanSheet";
import { embed } from "../vision/embedder";
import { topProducts } from "../vision/vector";
import { useVisionIndex } from "../vision/visionIndex";
import { suggestFromMatches, type Suggestion } from "./suggest";

export type AiProduct = { name: string; category_id: number | null; description: string; price_cents: number | null; attrs: Record<string, string> };
type AiStatus = { enabled: boolean; used: number; limit: number; product_fill?: boolean };

/** Alta con foto: la foto queda como primera foto, sugiere categoría y precio de los parecidos (gratis, en el
 *  dispositivo) y, si el dueño quiere, "Llenar con IA" (gasta 1 consulta). Siempre se puede llenar a mano. */
export function PhotoStart({ categoryName, onPhoto, onCategory, onPrice, onAi }: {
  categoryName: (id: number) => string | undefined;
  onPhoto: (b: Blob) => void;
  onCategory: (id: number) => void;
  onPrice: (cents: number) => void;
  onAi: (r: AiProduct) => void;
}) {
  const index = useVisionIndex(true);
  const ai = useQuery({ queryKey: ["ai-status"], queryFn: () => api<AiStatus>("/api/vision/ai"), retry: false, staleTime: 30_000 });
  const [thumb, setThumb] = useState<string | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [similar, setSimilar] = useState<number[]>([]);
  const [sug, setSug] = useState<Suggestion | null>(null);
  const [phase, setPhase] = useState<"idle" | "looking" | "done">("idle");
  const [aiBusy, setAiBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function pick(f: File) {
    setMsg(null);
    setSug(null);
    setPhase("looking");
    const small = await compressImage(f);
    onPhoto(small);
    setThumb((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(small); });
    try {
      const bmp = await createImageBitmap(f);
      setImage(toDataUrl(bmp));
      const items = index.data ?? (await index.refetch()).data ?? []; // la foto puede llegar antes que el índice
      if (items.length) {
        const top = topProducts(items, await embed(bmp, 0.85), 5);
        setSimilar(top.map((t) => t.product_id));
        const byId = await productsById(top.map((t) => t.product_id));
        setSug(suggestFromMatches(top.map((t) => ({ productId: t.product_id, score: t.score })), [...byId.values()]));
      }
    } catch {
      /* sin modelo o sin fotos preparadas: se llena a mano */
    } finally {
      setPhase("done");
    }
  }

  async function fill() {
    if (!image) return;
    setAiBusy(true);
    setMsg(null);
    try {
      const r = await api<AiProduct>("/api/vision/ai/product", { method: "POST", json: { image, similar } });
      onAi(r);
      setMsg("Listo. Revisa lo que llenó la IA antes de guardar.");
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "La IA no respondió. Llena los datos a mano.");
    } finally {
      setAiBusy(false);
      ai.refetch();
    }
  }

  const left = ai.data ? Math.max(0, ai.data.limit - ai.data.used) : 0;
  const canAi = !!ai.data?.enabled && ai.data.product_fill !== false && navigator.onLine && !!image && left > 0;
  const cat = sug?.categoryId != null ? categoryName(sug.categoryId) : undefined;

  return (
    <section aria-label="Empezar con una foto" className="grid gap-3 rounded-3xl border border-dashed border-line p-4">
      <div className="flex flex-wrap items-center gap-3">
        {thumb && <img src={thumb} alt="Foto elegida" className="size-16 rounded-2xl object-cover" />}
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-ink px-5 font-semibold hover:bg-surface">
          <Camera className="size-5" aria-hidden /> {thumb ? "Cambiar foto" : "Empezar con una foto"}
          <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Foto del producto nuevo"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) pick(f); }} />
        </label>
        {phase === "looking" && <span className="inline-flex items-center gap-2 text-sm text-muted"><Loader2 className="size-4 animate-spin" aria-hidden /> Buscando parecidos…</span>}
      </div>
      {phase === "idle" && <p className="text-sm text-muted">Opcional. La foto queda como primera foto del producto y te sugerimos categoría y precio. También puedes llenar todo a mano.</p>}
      {phase === "done" && (
        <div className="flex flex-wrap items-center gap-2" aria-live="polite">
          {sug ? (
            <>
              <span className="text-sm text-muted">Parecidos en tu inventario:</span>
              {cat && <button type="button" className="rounded-full bg-surface px-3 py-1.5 text-sm font-semibold hover:bg-line" onClick={() => onCategory(sug.categoryId!)}>Usar {cat}</button>}
              {sug.priceCents > 0 && (
                <button type="button" className="rounded-full bg-surface px-3 py-1.5 text-sm font-semibold hover:bg-line" onClick={() => onPrice(sug.priceCents)}>
                  Usar {formatMoney(sug.priceCents)}{sug.minCents !== sug.maxCents && <span className="font-normal text-muted"> (de {formatMoney(sug.minCents)} a {formatMoney(sug.maxCents)})</span>}
                </button>
              )}
            </>
          ) : (
            <span className="text-sm text-muted">No encontramos productos parecidos. Llena los datos a mano.</span>
          )}
        </div>
      )}
      {canAi && (
        <button type="button" onClick={fill} disabled={aiBusy} className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-full bg-wine px-5 font-semibold text-wine-ink disabled:opacity-60">
          {aiBusy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
          ✦ Llenar con IA — usa 1 de tus {left} consultas
        </button>
      )}
      {msg && <p className="text-sm" role="status">{msg}</p>}
    </section>
  );
}
