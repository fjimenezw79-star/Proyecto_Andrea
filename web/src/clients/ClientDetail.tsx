import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { api, ApiError } from "../lib/api";
import { levelProgress } from "../lib/loyalty";
import { formatMoney } from "../lib/money";
import { useBusinessSettings } from "../lib/settings";
import { dateMx, type Client } from "../lib/opTypes";
import { Button } from "../ui/Button";
import { Field } from "../ui/Input";
import { useToast } from "../ui/Toast";

type Detail = { client: Client; total_spent_cents: number; sales: { id: string; folio: number; total_cents: number; status: string; created_at: string }[]; layaways: { id: string; folio: number; total_cents: number; paid_cents: number; status: string; deadline: string }[] };

export function ClientDetail() {
  const { id } = useParams();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["client", id], queryFn: () => api<Detail>(`/api/clients/${id}`) });
  const settings = useBusinessSettings().data;
  const [form, setForm] = useState<{ name: string; phone: string; notes: string; birth_day: string; birth_month: string; birth_year: string; marketing_ok: boolean } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const d = q.data;
  if (q.isLoading) return <p className="p-8 text-muted">Cargando…</p>;
  if (!d) return <p className="p-8 text-muted">No encontramos ese cliente.</p>;
  const c = d.client;
  const f = form ?? { name: c.name, phone: c.phone, notes: c.notes, birth_day: c.birth_day ? String(c.birth_day) : "", birth_month: c.birth_month ? String(c.birth_month) : "",
    birth_year: c.birth_year ? String(c.birth_year) : "", marketing_ok: c.marketing_ok !== false };
  const prog = settings ? levelProgress(c.spent_12m_cents ?? 0, settings) : null;
  const worth = settings ? c.points * settings.point_value_cents : 0;

  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      const num = (v: string) => (v.trim() ? Number(v) : null);
      await api(`/api/clients/${c.id}`, { method: "PATCH", json: { name: f.name, phone: f.phone, notes: f.notes, marketing_ok: f.marketing_ok,
        birth_day: num(f.birth_day), birth_month: num(f.birth_month), birth_year: num(f.birth_year) } });
      toast("Cliente actualizado.", "ok");
      setErrors({});
      setForm(null);
      qc.invalidateQueries({ queryKey: ["client", id] });
    } catch (err) {
      const a = err instanceof ApiError ? err : null;
      setErrors({ [a?.field ?? "form"]: a?.message ?? "No se pudo guardar." });
    }
  }

  return (
    <section className="mx-auto max-w-4xl px-4 pb-12 pt-6 md:px-8">
      <Link to="/clientes" className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden /> Clientes</Link>
      <h1 className="font-serif text-5xl leading-none md:text-6xl">{c.name}</h1>
      {prog && (
        <div className={`loyalty-card loyalty-${prog.level.toLowerCase()} mt-6 grid gap-3 rounded-3xl p-5`} data-testid="loyalty-card">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-serif text-3xl">Nivel {prog.level}</p>
            <p className="tnum text-sm font-semibold">{c.points.toLocaleString("es-MX")} puntos · equivalen a {formatMoney(worth)}</p>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-black/10" role="progressbar" aria-label={prog.next ? `Avance a nivel ${prog.next}` : "Nivel máximo"} aria-valuenow={prog.pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-current" style={{ width: `${prog.pct}%` }} />
          </div>
          <p className="text-sm">{prog.next ? `Le faltan ${formatMoney(prog.missingCents)} de compras para llegar a ${prog.next}.` : "Es de nuestros mejores clientes."} <span className="opacity-75">Compras de los últimos 12 meses: {formatMoney(c.spent_12m_cents ?? 0)}.</span></p>
        </div>
      )}
      <dl className="mt-6 grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-line bg-line">
        <div className="bg-paper px-5 py-4"><dt className="text-sm text-muted">Puntos</dt><dd className="tnum font-serif text-3xl">{c.points} puntos</dd></div>
        <div className="bg-paper px-5 py-4"><dt className="text-sm text-muted">Saldo a favor</dt><dd className="tnum font-serif text-3xl">{formatMoney(c.credit_cents)}</dd></div>
        <div className="bg-paper px-5 py-4"><dt className="text-sm text-muted">Ha comprado</dt><dd className="tnum font-serif text-3xl">{formatMoney(d.total_spent_cents)}</dd></div>
      </dl>
      <form onSubmit={save} className="mt-8 grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Nombre" value={f.name} onChange={(e) => setForm({ ...f, name: e.target.value })} error={errors.name} />
        <Field label="Teléfono" inputMode="tel" value={f.phone} onChange={(e) => setForm({ ...f, phone: e.target.value })} error={errors.phone} />
        <fieldset className="grid grid-cols-3 gap-2 sm:col-span-2">
          <legend className="mb-1.5 text-sm font-semibold">Cumpleaños <span className="font-normal text-muted">(el año es opcional)</span></legend>
          <Field label="Día" inputMode="numeric" value={f.birth_day} onChange={(e) => setForm({ ...f, birth_day: e.target.value.replace(/\D/g, "").slice(0, 2) })} error={errors.birth_day} />
          <label className="grid content-start gap-1.5 text-sm font-semibold">
            Mes
            <select value={f.birth_month} onChange={(e) => setForm({ ...f, birth_month: e.target.value })} aria-invalid={errors.birth_month ? true : undefined} className="min-h-11 rounded-xl border border-line bg-paper px-3 font-normal">
              <option value="">—</option>
              {["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"].map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
            {errors.birth_month && <span className="font-normal text-danger">{errors.birth_month}</span>}
          </label>
          <Field label="Año" inputMode="numeric" value={f.birth_year} onChange={(e) => setForm({ ...f, birth_year: e.target.value.replace(/\D/g, "").slice(0, 4) })} error={errors.birth_year} />
        </fieldset>
        <label className="flex items-center gap-3 font-semibold sm:col-span-2">
          <input type="checkbox" checked={f.marketing_ok} onChange={(e) => setForm({ ...f, marketing_ok: e.target.checked })} className="size-5" />
          Acepta mensajes por WhatsApp (felicitación de cumpleaños)
        </label>
        <Field label="Notas" value={f.notes} onChange={(e) => setForm({ ...f, notes: e.target.value })} className="sm:col-span-2" />
        {errors.form && <p role="alert" className="text-sm text-danger">{errors.form}</p>}
        {form && <Button type="submit" className="justify-self-start">Guardar cambios</Button>}
      </form>
      {d.layaways.length > 0 && (
        <>
          <h2 className="mb-3 mt-10 font-serif text-3xl">Apartados</h2>
          <ul className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line">
            {d.layaways.map((l) => (
              <li key={l.id} className="bg-paper"><Link to={`/apartados/${l.id}`} className="flex justify-between px-4 py-3 hover:bg-surface"><span>#{l.folio} · {l.status === "pending" ? `vence ${dateMx(l.deadline)}` : l.status === "settled" ? "Liquidado" : "Cancelado"}</span><span className="tnum">{formatMoney(l.paid_cents)} / {formatMoney(l.total_cents)}</span></Link></li>
            ))}
          </ul>
        </>
      )}
      <h2 className="mb-3 mt-10 font-serif text-3xl">Compras</h2>
      {d.sales.length === 0 ? <p className="text-muted">Todavía no tiene compras.</p> : (
        <ul className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line">
          {d.sales.map((s) => (
            <li key={s.id} className={`flex justify-between bg-paper px-4 py-3 ${s.status === "cancelled" ? "text-muted line-through" : ""}`}><span>Venta #{s.folio} · {dateMx(s.created_at)}</span><span className="tnum">{formatMoney(s.total_cents)}</span></li>
          ))}
        </ul>
      )}
    </section>
  );
}
