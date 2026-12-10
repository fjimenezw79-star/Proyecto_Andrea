import { ChevronLeft, ChevronRight } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { easeOutCubic, PILA, stackTransform } from "./carousel3d";

type Photo = { url: string; alt: string };
const GAP = 14;

/** Carrusel "Pila 3D": se desliza con el dedo (scroll nativo), flechas, teclado o miniaturas.
 *  Las fotos siguientes esperan apiladas detrás y emergen al frente; la anterior sale girando. */
export function Carousel3D({ photos, index, onIndexChange, thumbs = true, label = "Fotos" }: {
  photos: Photo[]; index?: number; onIndexChange?: (i: number) => void; thumbs?: boolean; label?: string;
}) {
  const reduce = useReducedMotion();
  const track = useRef<HTMLDivElement>(null);
  const [cur, setCur] = useState(0);
  const [entering, setEntering] = useState(!reduce);
  const anim = useRef(0);
  const many = photos.length > 1;
  // la entrada se repite solo si cambian las fotos, no si el padre vuelve a crear el arreglo
  const sig = photos.map((p) => p.url).join("|");

  const place = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const slides = [...el.children] as HTMLElement[];
    if (!slides.length) return;
    const step = slides[0].offsetWidth + GAP;
    const mid = el.scrollLeft + el.clientWidth / 2;
    let best = 0, bestD = Infinity;
    slides.forEach((s, i) => {
      const d = (s.offsetLeft + s.offsetWidth / 2 - mid) / step;
      if (Math.abs(d) < bestD) { bestD = Math.abs(d); best = i; }
      if (reduce) return;
      const st = stackTransform(d, step);
      s.style.transform = st.transform;
      s.style.opacity = String(st.opacity);
      s.style.zIndex = String(st.zIndex);
    });
    setCur((c) => (c === best ? c : best));
  }, [reduce]);

  // avisa al padre cuando cambia la foto del frente
  useEffect(() => { onIndexChange?.(cur); }, [cur, onIndexChange]);

  const go = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    const target = Math.max(0, Math.min(photos.length - 1, i));
    const s = el.children[target] as HTMLElement;
    const to = s.offsetLeft + s.offsetWidth / 2 - el.clientWidth / 2;
    cancelAnimationFrame(anim.current);
    if (reduce) { el.scrollLeft = to; return; }
    const from = el.scrollLeft, t0 = performance.now();
    el.style.scrollSnapType = "none"; // el imán del scroll interrumpiría la animación suave
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / PILA.navMs);
      el.scrollLeft = from + (to - from) * easeOutCubic(t);
      if (t < 1) anim.current = requestAnimationFrame(tick);
      else el.style.scrollSnapType = "";
    };
    anim.current = requestAnimationFrame(tick);
  }, [photos.length, reduce]);

  // el padre puede elegir la foto (miniaturas propias)
  useEffect(() => { if (index !== undefined && index !== cur) go(index); }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  // entrada: las fotos llegan desde el fondo
  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    el.scrollLeft = 0;
    if (reduce) { place(); return; }
    ([...el.children] as HTMLElement[]).forEach((s, i) => {
      s.style.transform = `translate3d(0, 40px, -${900 + i * 180}px) rotateX(22deg)`;
      s.style.opacity = "0";
    });
    setEntering(true);
    const r = requestAnimationFrame(() => requestAnimationFrame(place));
    const t = setTimeout(() => setEntering(false), PILA.enterMs + 50);
    return () => { cancelAnimationFrame(r); clearTimeout(t); };
  }, [sig, place, reduce]);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };
    el.addEventListener("scroll", onScroll, { passive: true });
    // si la persona toca o gira la rueda, manda ella: se detiene la animación de las flechas
    const takeOver = () => { cancelAnimationFrame(anim.current); el.style.scrollSnapType = ""; };
    el.addEventListener("pointerdown", takeOver);
    el.addEventListener("wheel", takeOver, { passive: true });
    const ro = new ResizeObserver(onScroll);
    ro.observe(el);
    return () => { el.removeEventListener("scroll", onScroll); el.removeEventListener("pointerdown", takeOver); el.removeEventListener("wheel", takeOver); ro.disconnect(); cancelAnimationFrame(raf); cancelAnimationFrame(anim.current); };
  }, [place]);

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowRight") { e.preventDefault(); go(cur + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); go(cur - 1); }
  }

  if (!photos.length) return <div className="aspect-square rounded-3xl bg-surface" />;
  return (
    <div className="grid gap-3" role="group" aria-roledescription="carrusel" aria-label={label}>
      <div
        ref={track}
        tabIndex={many ? 0 : -1}
        onKeyDown={onKey}
        aria-label={many ? "Desliza o usa las flechas para ver más fotos" : undefined}
        className="flex snap-x snap-mandatory overflow-x-auto rounded-3xl pb-10 pt-4 outline-none [perspective:1200px] [perspective-origin:50%_40%] [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-wine"
        style={{ gap: GAP }}
      >
        {photos.map((ph, i) => (
          <div
            key={ph.url}
            className={`relative aspect-square shrink-0 snap-center rounded-3xl bg-paper [transform-style:preserve-3d] ${many ? "basis-[80%] first:ml-[10%] last:mr-[10%]" : "basis-full"}`}
            style={{
              boxShadow: "0 0 0 1.3px var(--edge), 0 30px 50px -22px var(--drop), 0 0 30px var(--halo2)",
              transition: entering ? `transform ${PILA.enterMs}ms cubic-bezier(.16,1,.3,1), opacity ${PILA.enterMs}ms` : undefined,
              willChange: "transform, opacity",
            }}
            aria-hidden={i !== cur}
          >
            <img src={ph.url} alt={i === cur ? ph.alt : ""} draggable={false} className="size-full rounded-3xl object-cover" />
            <span className="pointer-events-none absolute inset-0 rounded-3xl bg-[linear-gradient(125deg,rgba(255,255,255,.4),transparent_38%)]" />
          </div>
        ))}
      </div>
      {many && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5" aria-hidden>
            {photos.map((ph, i) => <span key={ph.url} className={`h-1.5 rounded-full transition-all duration-300 ${i === cur ? "w-6 bg-wine" : "w-1.5 bg-muted/40"}`} />)}
          </div>
          <span className="tnum text-sm font-bold" aria-live="polite">{cur + 1} / {photos.length}</span>
          <div className="flex gap-2">
            <button type="button" onClick={() => go(cur - 1)} disabled={cur === 0} className="glass-light grid size-11 place-items-center rounded-full disabled:opacity-40" aria-label="Foto anterior"><ChevronLeft className="size-5" aria-hidden /></button>
            <button type="button" onClick={() => go(cur + 1)} disabled={cur === photos.length - 1} className="glass-light grid size-11 place-items-center rounded-full disabled:opacity-40" aria-label="Foto siguiente"><ChevronRight className="size-5" aria-hidden /></button>
          </div>
        </div>
      )}
      {many && thumbs && (
        <div className="flex gap-2 overflow-x-auto">
          {photos.map((ph, i) => (
            <button key={ph.url} type="button" onClick={() => go(i)} aria-label={`Ver foto ${i + 1}`} aria-current={i === cur} className={`size-14 shrink-0 overflow-hidden rounded-xl transition ${i === cur ? "-translate-y-0.5 ring-2 ring-wine" : "opacity-60"}`}>
              <img src={ph.url} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
