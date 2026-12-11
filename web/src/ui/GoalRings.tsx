import { useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import { ringProgress, shouldCelebrate, useGoal, type Goal } from "../admin/goal";
import { formatMoney } from "../lib/money";
import { localDay } from "../lib/promos";
import { useToast } from "./Toast";

type Ring = { key: string; label: string; pct: number; color: string; text: string };

function rings(g: Goal): Ring[] {
  return [
    { key: "sales", label: "Ventas", pct: ringProgress(g.sales_cents, g.goal_sales_cents), color: "var(--wine)",
      text: `${formatMoney(Math.max(0, g.sales_cents))} de ${formatMoney(g.goal_sales_cents)}` },
    { key: "pieces", label: "Piezas", pct: ringProgress(g.pieces, g.goal_pieces), color: "var(--accent2)", text: `${g.pieces} de ${g.goal_pieces} piezas` },
    { key: "clients", label: "Clientes", pct: ringProgress(g.tickets, g.goal_clients), color: "var(--ok)", text: `${g.tickets} de ${g.goal_clients} clientes` },
  ];
}

function Rings({ rs, size }: { rs: Ring[]; size: number }) {
  const stroke = size > 80 ? 14 : 5;
  const gap = size > 80 ? 4 : 1.5;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="shrink-0 -rotate-90">
      {rs.map((r, i) => {
        const rad = size / 2 - stroke / 2 - i * (stroke + gap);
        const c = 2 * Math.PI * rad;
        return (
          <g key={r.key}>
            <circle cx={size / 2} cy={size / 2} r={rad} fill="none" stroke={r.color} strokeOpacity={0.16} strokeWidth={stroke} />
            <circle data-progress={String(r.pct)} cx={size / 2} cy={size / 2} r={rad} fill="none" stroke={r.color} strokeWidth={stroke}
              strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - r.pct)} style={{ transition: "stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)" }} />
          </g>
        );
      })}
    </svg>
  );
}

const hidden = (g: Goal) => g.goal_sales_cents <= 0 && g.goal_pieces <= 0 && g.goal_clients <= 0;
const mineText = (g: Goal) => `Tu aporte hoy: ${formatMoney(g.mine.sales_cents)} en ${g.mine.tickets} ${g.mine.tickets === 1 ? "venta" : "ventas"}`;

/** Anillos grandes del Panel: meta única de la tienda y lo que lleva cada quien. */
export function GoalRingsView({ goal }: { goal: Goal }) {
  if (hidden(goal)) return null;
  const rs = rings(goal);
  return (
    <section aria-label="Meta del día" className="glass mt-4 flex flex-wrap items-center gap-6 rounded-3xl p-5" data-testid="goal-rings">
      <Rings rs={rs} size={168} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold uppercase tracking-wide text-muted">Meta del día</p>
        <ul className="mt-2 grid gap-1.5">
          {rs.map((r) => (
            <li key={r.key} className="flex items-center gap-2">
              <span className="size-3 shrink-0 rounded-full" style={{ background: r.color }} aria-hidden />
              <span className="font-semibold">{r.label}</span>
              <span className="tnum text-muted">{r.text} · {Math.round(r.pct * 100)}%</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-muted">{mineText(goal)}</p>
      </div>
    </section>
  );
}

/** Versión chica para el carrito: se toca para ver el detalle. */
export function GoalRingsMini({ goal }: { goal: Goal }) {
  const [open, setOpen] = useState(false);
  if (hidden(goal)) return null;
  const rs = rings(goal);
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="goal-mini"
        aria-label={`Meta del día: ventas ${Math.round(rs[0].pct * 100)}%`} className="grid place-items-center rounded-full p-1 hover:bg-surface">
        <Rings rs={rs} size={44} />
      </button>
      {open && (
        <div role="status" className="glass absolute right-0 top-full z-20 mt-2 w-64 rounded-2xl p-3 text-sm shadow-lg">
          {rs.map((r) => <p key={r.key}><b>{r.label}:</b> <span className="tnum">{r.text} · {Math.round(r.pct * 100)}%</span></p>)}
          <p className="mt-1 text-muted">{mineText(goal)}</p>
        </div>
      )}
    </div>
  );
}

function Confetti() {
  const colors = ["var(--wine)", "var(--accent2)", "var(--ok)", "#f5b700"];
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {Array.from({ length: 28 }, (_, i) => (
        <span key={i} className="ma-confetti" style={{ left: `${(i * 37) % 100}%`, background: colors[i % 4], animationDelay: `${(i % 7) * 60}ms` }} />
      ))}
    </div>
  );
}

/** Lee la meta, festeja una vez al día al llegar al 100% de ventas y pinta la versión pedida. */
export function GoalRings({ size = "lg" }: { size?: "lg" | "mini" }) {
  const { user } = useAuth();
  const goal = useGoal(user?.id ?? null);
  const toast = useToast();
  const reduce = useReducedMotion();
  const [party, setParty] = useState(false);
  const pct = goal ? ringProgress(goal.sales_cents, goal.goal_sales_cents) : 0;
  useEffect(() => {
    if (!goal || !shouldCelebrate(localDay(), pct, window.localStorage)) return;
    toast("¡Meta del día cumplida!", "ok");
    if (reduce) return;
    setParty(true);
    const t = setTimeout(() => setParty(false), 1800);
    return () => clearTimeout(t);
  }, [goal, pct, reduce, toast]);
  if (!goal) return null;
  return (
    <>
      {size === "lg" ? <GoalRingsView goal={goal} /> : <GoalRingsMini goal={goal} />}
      {party && <Confetti />}
    </>
  );
}
