import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useAuth } from "../auth/AuthProvider";
import { api } from "../lib/api";
import { formatMoney } from "../lib/money";
import { dateMx } from "../lib/opTypes";
import { BarList } from "../ui/charts/BarList";
import { LineChart } from "../ui/charts/LineChart";
import { Sparkline } from "../ui/charts/Sparkline";
import { CountUp } from "../ui/CountUp";
import { GoalRings } from "../ui/GoalRings";
import { SeasonDecor } from "../ui/SeasonDecor";
import { AlertsPanel } from "./AlertsPanel";
import { BirthdaysCard } from "./BirthdaysCard";
import { trend, type Trend } from "./trend";

type Dash = {
  today_cents: number; today_tickets: number; month_cents: number; month_profit_cents?: number; month_net_profit_cents?: number;
  today_prev_cents: number; month_prev_cents: number;
  daily: { date: string; net_cents: number }[];
  by_category: { category: string; net_cents: number }[];
  top: { product_id: number | null; name: string; qty: number; thumb_url: string | null }[];
  layaways_due: { id: string; folio: number; client_name: string; deadline: string; days_left: number; balance_cents: number }[];
  low_stock: { variant_id: number; product_id: number; sku: string; name: string; stock: number }[];
  depletion: { variant_id: number; sku: string; name: string; stock: number; sold_30d: number; days_left: number }[];
};

const short = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-MX", { day: "numeric", month: "short" });

function TrendTag({ t, vs }: { t: Trend | null; vs: string }) {
  if (!t) return <span className="text-sm text-muted">— {vs}</span>;
  const color = t.dir === "up" ? "text-ok" : t.dir === "down" ? "text-danger" : "text-muted";
  return (
    <span className="text-sm text-muted">
      <b className={color}>{t.dir === "up" ? "▲" : t.dir === "down" ? "▼" : "="} {Math.abs(t.pct)}%</b> {vs}
    </span>
  );
}

function Kpi({ i, label, cents, children, spark, accent = false }: { i: number; label: string; cents: number; children?: ReactNode; spark?: number[]; accent?: boolean }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.06, duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}
      className={`glass grid content-start gap-1 rounded-[26px] p-5 ${accent ? "halo" : ""}`}
    >
      <p className="text-sm text-muted">{label}</p>
      <CountUp cents={cents} className="block text-[2rem] font-bold leading-tight tracking-tight" />
      {children}
      {spark && <div className="mt-2"><Sparkline values={spark} /></div>}
    </motion.div>
  );
}

function Panel({ label, title, children, className = "" }: { label: string; title: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={label} className={`glass rounded-[26px] p-5 ${className}`}>
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api<Dash>("/api/dashboard"), refetchInterval: 60_000 });
  const d = q.data;
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";
  const days = d?.daily ?? [];
  const last7 = days.slice(-7).map((x) => x.net_cents);
  const monthDays = days.slice(-new Date().getDate()).map((x) => x.net_cents);
  let run = 0;
  const monthCumulative = monthDays.map((v) => (run += v));
  return (
    <section className="relative px-4 pb-12 pt-6 md:px-8">
      <SeasonDecor />
      <p className="text-sm text-muted">{new Date().toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" })}</p>
      <h1 className="font-serif text-5xl leading-none md:text-6xl">{hello}, {user?.full_name || user?.username}</h1>
      {d && (
        <>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi i={0} label="Ventas de hoy" cents={d.today_cents} spark={last7} accent>
              <TrendTag t={trend(d.today_cents, d.today_prev_cents)} vs="vs. mismo día de la semana pasada" />
              <span className="text-sm text-muted">{d.today_tickets} {d.today_tickets === 1 ? "venta" : "ventas"}</span>
            </Kpi>
            <Kpi i={1} label="Ventas del mes" cents={d.month_cents} spark={monthCumulative}>
              <TrendTag t={trend(d.month_cents, d.month_prev_cents)} vs="vs. mes pasado a la misma fecha" />
            </Kpi>
            {d.month_profit_cents !== undefined && (
              <Kpi i={2} label="Utilidad del mes" cents={d.month_profit_cents}>
                <span className="text-sm text-muted">Después de gastos: {formatMoney(d.month_net_profit_cents ?? 0)}</span>
                {d.month_cents > 0 && <span className="text-sm text-muted">Margen {Math.round((d.month_profit_cents / d.month_cents) * 100)}%</span>}
              </Kpi>
            )}
            <Kpi i={3} label="Promedio por día (30 días)" cents={Math.round(days.reduce((s, x) => s + x.net_cents, 0) / Math.max(1, days.length))} spark={days.map((x) => x.net_cents)} />
          </div>
          <GoalRings />
          <AlertsPanel />
          <BirthdaysCard className="mt-4" />
          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Panel label="Ventas por día" title="Ventas por día · últimos 30 días" className="lg:col-span-2">
              <LineChart title="Ventas netas por día, últimos 30 días" points={days.map((x) => ({ label: short(x.date), value: x.net_cents }))} />
            </Panel>
            <Panel label="Por departamento" title="Por departamento · este mes">
              <BarList title="Ventas por departamento este mes" rows={d.by_category.map((c) => ({ label: c.category, value: c.net_cents }))} />
            </Panel>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Panel label="Lo más vendido" title="Lo más vendido · 30 días">
              {d.top.length === 0 ? <p className="text-muted">Todavía no hay ventas en los últimos 30 días.</p> : (
                <ul className="grid gap-2">
                  {d.top.map((t) => (
                    <li key={t.product_id ?? t.name}>
                      <Link to={t.product_id ? `/inventario/${t.product_id}` : "/inventario"} className="flex items-center gap-3 rounded-2xl p-1.5 hover:bg-surface/60">
                        {t.thumb_url ? <img src={t.thumb_url} alt="" className="size-11 shrink-0 rounded-xl object-cover" /> : <span className="size-11 shrink-0 rounded-xl bg-surface" />}
                        <span className="min-w-0 flex-1 truncate font-semibold">{t.name}</span>
                        <span className="tnum rounded-full bg-surface px-2.5 py-0.5 text-sm font-bold text-wine">{t.qty}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel label="Se agota pronto" title="Se agota pronto">
              {d.depletion.length === 0 ? <p className="text-muted">Al ritmo de venta actual, nada se agota en las próximas dos semanas.</p> : (
                <ul className="grid gap-2">
                  {d.depletion.map((x) => (
                    <li key={x.variant_id} className="flex items-center justify-between gap-3">
                      <span className="min-w-0"><span className="block truncate font-semibold">{x.name}</span><span className="text-sm text-muted">{x.stock} {x.stock === 1 ? "pieza" : "piezas"} · vendió {x.sold_30d} en 30 días</span></span>
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-surface px-2.5 py-0.5 text-sm font-bold text-wine">~{x.days_left} días</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel label="Stock bajo" title="Stock bajo">
              {d.low_stock.length === 0 ? <p className="text-muted">Todo con existencias suficientes.</p> : (
                <ul className="grid gap-1">
                  {d.low_stock.slice(0, 8).map((x) => (
                    <li key={x.variant_id}><Link to={`/inventario/${x.product_id}`} className="flex justify-between gap-3 rounded-xl px-2 py-1.5 hover:bg-surface/60"><span className="min-w-0 truncate font-semibold">{x.name}</span><span className="tnum shrink-0">{x.stock === 0 ? "Agotado" : `${x.stock} ${x.stock === 1 ? "pieza" : "piezas"}`}</span></Link></li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel label="Apartados por vencer" title="Apartados por vencer">
              {d.layaways_due.length === 0 ? <p className="text-muted">Ninguno en los próximos 7 días.</p> : (
                <ul className="grid gap-1">
                  {d.layaways_due.map((l) => (
                    <li key={l.id}><Link to={`/apartados/${l.id}`} className="flex justify-between gap-3 rounded-xl px-2 py-1.5 hover:bg-surface/60"><span className="min-w-0"><span className="block truncate font-semibold">#{l.folio} {l.client_name}</span><span className={`block text-sm ${l.days_left < 0 ? "font-semibold text-danger" : "text-muted"}`}>{l.days_left < 0 ? `Venció el ${dateMx(l.deadline)}` : l.days_left === 0 ? "Vence hoy" : `Vence en ${l.days_left} días`}</span></span><span className="tnum shrink-0 font-bold">{formatMoney(l.balance_cents)}</span></Link></li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </>
      )}
    </section>
  );
}
