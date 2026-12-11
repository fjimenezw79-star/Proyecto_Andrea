import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "../lib/api";
import { dateMx } from "../lib/opTypes";
import { fromApi, localDay, promoState, WEEKDAYS, type ApiPromo, type PromoRule, type PromoState } from "../lib/promos";
import type { Category, Product } from "../lib/types";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Dialog";
import { Field } from "../ui/Input";
import { useToast } from "../ui/Toast";

const CHIP: Record<PromoState, string> = {
  "Activa hoy": "bg-ok/20 text-ink",
  "Hoy no aplica": "bg-surface text-ink",
  Programada: "bg-wine/15 text-ink",
  Terminó: "bg-surface text-ink",
  Pausada: "bg-surface text-ink",
};

function flat(cats: Category[], depth = 0): { id: number; name: string }[] {
  return cats.flatMap((c) => [{ id: c.id, name: `${"— ".repeat(depth)}${c.name}` }, ...flat(c.children ?? [], depth + 1)]);
}

function describe(p: PromoRule, cats: { id: number; name: string }[]): string {
  const what = p.kind === "two_for_one" ? "2x1" : `${p.percent}% de descuento`;
  const where = p.scope === "all" ? "en toda la tienda" : p.scope === "category" ? `en ${cats.find((c) => c.id === p.categoryId)?.name.replace(/^(— )+/, "") ?? "un departamento"}` : "en un producto";
  const days = p.weekdays === 127 ? "" : ` · ${WEEKDAYS.filter((d) => p.weekdays & d.bit).map((d) => d.name).join(", ")}`;
  return `${what} ${where}${days}`;
}

type Draft = { id?: number; name: string; kind: "percent" | "two_for_one"; percent: string; scope: "all" | "category" | "product";
  categoryId: string; product: { id: number; name: string } | null; startsOn: string; endsOn: string; weekdays: number; noReturns: boolean; active: boolean };

const empty = (): Draft => ({ name: "", kind: "percent", percent: "15", scope: "all", categoryId: "", product: null,
  startsOn: localDay(), endsOn: localDay(), weekdays: 127, noReturns: false, active: true });

export function PromotionsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["promotions"], queryFn: () => api<{ promotions: ApiPromo[] }>("/api/promotions") });
  const cq = useQuery({ queryKey: ["categories"], queryFn: () => api<{ categories: Category[] }>("/api/categories") });
  const cats = flat(cq.data?.categories ?? []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const today = localDay();
  const list = (q.data?.promotions ?? []).map(fromApi);

  async function toggle(p: PromoRule) {
    try {
      await api(`/api/promotions/${p.id}`, { method: "PATCH", json: { active: !p.active } });
      qc.invalidateQueries({ queryKey: ["promotions"] });
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "No se pudo cambiar.", "error");
    }
  }

  function edit(p: PromoRule) {
    setDraft({ id: p.id, name: p.name, kind: p.kind, percent: String(p.percent ?? 15), scope: p.scope, categoryId: p.categoryId ? String(p.categoryId) : "",
      product: p.productId ? { id: p.productId, name: `Producto #${p.productId}` } : null, startsOn: p.startsOn, endsOn: p.endsOn,
      weekdays: p.weekdays, noReturns: p.noReturns, active: p.active });
  }

  return (
    <section className="mx-auto max-w-4xl px-4 pb-12 pt-6 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-serif text-5xl leading-none md:text-6xl">Promociones</h1>
        <Button onClick={() => setDraft(empty())}><Plus className="size-4" aria-hidden />Nueva promoción</Button>
      </div>
      <p className="mt-3 max-w-2xl text-muted">Se aplican solas al cobrar, también sin señal. Si un producto tiene dos promociones, se usa la que deja más barato.</p>
      <ul aria-label="Promociones" className="mt-8 grid gap-px overflow-hidden rounded-2xl border border-line bg-line">
        {list.map((p) => {
          const st = promoState(p, today);
          return (
            <li key={p.id} className="grid grid-cols-[1fr_auto] items-center gap-3 bg-paper px-4 py-3">
              <button className="text-left" onClick={() => edit(p)}>
                <span className="flex flex-wrap items-center gap-2 font-semibold">{p.name}<span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${CHIP[st]}`}>{st}</span>{p.noReturns && <span className="rounded-full border border-danger/50 px-2.5 py-0.5 text-xs font-bold text-ink">Sin devolución</span>}</span>
                <span className="block text-sm text-muted">{describe(p, cats)} · {dateMx(p.startsOn)} a {dateMx(p.endsOn)}</span>
              </button>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" role="switch" checked={p.active} onChange={() => toggle(p)} className="size-5" aria-label={`${p.active ? "Pausar" : "Activar"} ${p.name}`} />
                {p.active ? "Activa" : "Pausada"}
              </label>
            </li>
          );
        })}
        {list.length === 0 && (
          <li className="grid place-items-center gap-2 bg-paper px-4 py-12 text-center text-muted">
            <BadgePercent className="size-8" aria-hidden />Aún no hay promociones. Crea la primera: por ejemplo, 15% en mochilas por regreso a clases.
          </li>
        )}
      </ul>
      {draft && <PromoDialog draft={draft} cats={cats} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); qc.invalidateQueries({ queryKey: ["promotions"] }); }} />}
    </section>
  );
}

function PromoDialog({ draft, cats, onClose, onSaved }: { draft: Draft; cats: { id: number; name: string }[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [d, setD] = useState<Draft>(draft);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const pq = useQuery({
    queryKey: ["promo-product-search", search],
    enabled: d.scope === "product" && search.trim().length >= 2,
    queryFn: () => api<{ products: Product[] }>(`/api/products?q=${encodeURIComponent(search.trim())}`),
  });
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    const body = { name: d.name, kind: d.kind, percent: d.kind === "percent" ? Number(d.percent) || 0 : null, scope: d.scope,
      category_id: d.scope === "category" ? Number(d.categoryId) || null : null, product_id: d.scope === "product" ? d.product?.id ?? null : null,
      starts_on: d.startsOn, ends_on: d.endsOn, weekdays: d.weekdays, no_returns: d.noReturns, active: d.active };
    try {
      await api(d.id ? `/api/promotions/${d.id}` : "/api/promotions", { method: d.id ? "PATCH" : "POST", json: body });
      toast(d.id ? "Promoción actualizada." : "Promoción creada.", "ok");
      onSaved();
    } catch (err) {
      const a = err instanceof ApiError ? err : null;
      setErrors({ [a?.field ?? "form"]: a?.message ?? "No se pudo guardar." });
    } finally {
      setBusy(false);
    }
  }

  const sel = "min-h-11 rounded-xl border border-line bg-paper px-3 font-normal";
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={d.id ? "Editar promoción" : "Nueva promoción"} wide>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Nombre" value={d.name} onChange={(e) => set({ name: e.target.value })} error={errors.name} placeholder="Regreso a clases" className="sm:col-span-2" />
        <fieldset className="grid gap-1.5 text-sm font-semibold">
          <legend className="mb-1.5">Tipo</legend>
          <div className="flex gap-2">
            {([["percent", "% de descuento"], ["two_for_one", "2x1"]] as const).map(([k, label]) => (
              <button type="button" key={k} aria-pressed={d.kind === k} onClick={() => set({ kind: k, noReturns: k === "two_for_one" ? true : d.noReturns })}
                className={`min-h-11 flex-1 rounded-xl border px-3 ${d.kind === k ? "border-ink bg-ink text-paper" : "border-line bg-paper"}`}>{label}</button>
            ))}
          </div>
          {errors.kind && <span className="font-normal text-danger">{errors.kind}</span>}
        </fieldset>
        {d.kind === "percent" ? (
          <Field label="Descuento (%)" inputMode="numeric" value={d.percent} onChange={(e) => set({ percent: e.target.value.replace(/\D/g, "") })} error={errors.percent} hint="De 1 a 90" />
        ) : (
          <p className="self-end text-sm text-muted">Por cada 2 piezas iguales, una sale gratis.</p>
        )}
        <label className="grid gap-1.5 text-sm font-semibold">
          Aplica en
          <select value={d.scope} onChange={(e) => set({ scope: e.target.value as Draft["scope"] })} className={sel}>
            <option value="all">Toda la tienda</option>
            <option value="category">Un departamento</option>
            <option value="product">Un producto</option>
          </select>
        </label>
        {d.scope === "category" && (
          <label className="grid gap-1.5 text-sm font-semibold">
            Departamento
            <select value={d.categoryId} onChange={(e) => set({ categoryId: e.target.value })} aria-invalid={errors.category_id ? true : undefined} className={`${sel} ${errors.category_id ? "border-danger" : ""}`}>
              <option value="">Elige…</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {errors.category_id && <span className="font-normal text-danger">{errors.category_id}</span>}
          </label>
        )}
        {d.scope === "product" && (
          <div className="grid gap-1.5">
            <Field label="Producto" value={d.product ? d.product.name : search} onChange={(e) => { set({ product: null }); setSearch(e.target.value); }} error={errors.product_id} placeholder="Busca por nombre o código" />
            {!d.product && (pq.data?.products ?? []).length > 0 && (
              <ul className="max-h-48 overflow-y-auto rounded-xl border border-line bg-paper">
                {pq.data!.products.slice(0, 8).map((p) => (
                  <li key={p.id}><button type="button" className="w-full px-3 py-2 text-left hover:bg-surface" onClick={() => set({ product: { id: p.id, name: p.name } })}>{p.name}</button></li>
                ))}
              </ul>
            )}
          </div>
        )}
        <Field label="Desde" type="date" value={d.startsOn} onChange={(e) => set({ startsOn: e.target.value })} error={errors.starts_on} />
        <Field label="Hasta" type="date" value={d.endsOn} onChange={(e) => set({ endsOn: e.target.value })} error={errors.ends_on} />
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-sm font-semibold">Días de la semana</legend>
          <div className="flex gap-1.5">
            {WEEKDAYS.map((w) => {
              const on = (d.weekdays & w.bit) !== 0;
              return (
                <button type="button" key={w.bit} aria-pressed={on} aria-label={w.name} onClick={() => set({ weekdays: d.weekdays ^ w.bit })}
                  className={`grid size-11 place-items-center rounded-full border font-bold ${on ? "border-ink bg-ink text-paper" : "border-line bg-paper text-muted"}`}>{w.short}</button>
              );
            })}
          </div>
          {errors.weekdays && <span className="text-sm text-danger">{errors.weekdays}</span>}
        </fieldset>
        <label className="flex items-start gap-3 font-semibold sm:col-span-2">
          <input type="checkbox" checked={d.noReturns} onChange={(e) => set({ noReturns: e.target.checked })} className="mt-0.5 size-5" />
          <span>No se aceptan devoluciones<span className="block text-sm font-normal text-muted">Solo el administrador podrá autorizar una devolución de estas piezas.</span></span>
        </label>
        {errors.form && <p role="alert" className="text-sm text-danger sm:col-span-2">{errors.form}</p>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="quiet" onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</Button>
        </div>
      </form>
    </Modal>
  );
}
