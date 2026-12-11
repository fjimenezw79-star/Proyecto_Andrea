import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Cake, Check, ChevronDown, MessageCircle } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import { useBusinessSettings } from "../lib/settings";
import { fillTemplate, waLink } from "../lib/whatsapp";

type Bday = { id: string; name: string; phone: string; points: number; greeted: boolean; birth_day: number; birth_month: number };
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Cumpleaños de hoy (y de esta semana, plegado) con "Felicitar por WhatsApp" — gratis, abre wa.me con el mensaje listo. */
export function BirthdaysCard({ className = "" }: { className?: string }) {
  const qc = useQueryClient();
  const settings = useBusinessSettings().data;
  const q = useQuery({ queryKey: ["birthdays"], queryFn: () => api<{ today: Bday[]; week: Bday[] }>("/api/clients/birthdays") });
  const [showWeek, setShowWeek] = useState(false);
  const today = q.data?.today ?? [];
  const week = q.data?.week ?? [];
  if (!q.data || (today.length === 0 && week.length === 0)) return null;

  function message(c: Bday) {
    return fillTemplate(settings?.birthday_message ?? "¡Feliz cumpleaños, {nombre}!", { nombre: c.name.split(" ")[0], puntos: c.points, negocio: settings?.business_name ?? "" });
  }
  function greeted(c: Bday) {
    api(`/api/clients/${c.id}/greeted`, { method: "POST" })
      .then(() => qc.invalidateQueries({ queryKey: ["birthdays"] }))
      .catch(() => {});
  }

  return (
    <section aria-labelledby="h-bday" className={`glass rounded-[26px] p-5 ${className}`}>
      <h2 id="h-bday" className="mb-3 flex items-center gap-2 font-serif text-3xl"><Cake className="size-6 text-wine" aria-hidden />Cumpleaños de hoy</h2>
      {today.length === 0 ? <p className="text-muted">Hoy nadie cumple años.</p> : (
        <ul className="grid gap-2" aria-label="Cumplen hoy">
          {today.map((c) => {
            const link = waLink(c.phone, message(c));
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{c.name}<span className="block text-sm font-normal text-muted">{c.points.toLocaleString("es-MX")} puntos</span></span>
                {c.greeted ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-ok/15 px-3 py-1.5 text-sm font-semibold"><Check className="size-4" aria-hidden />Felicitado</span>
                ) : link ? (
                  <a href={link} target="_blank" rel="noopener noreferrer" onClick={() => greeted(c)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#1f7a4d] px-4 font-semibold text-white">
                    <MessageCircle className="size-4" aria-hidden />Felicitar por WhatsApp
                  </a>
                ) : (
                  <span className="rounded-full bg-surface px-3 py-1.5 text-sm font-semibold">Sin WhatsApp</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {week.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <button className="inline-flex items-center gap-1 text-sm font-semibold" aria-expanded={showWeek} onClick={() => setShowWeek((s) => !s)}>
            <ChevronDown className={`size-4 transition-transform ${showWeek ? "rotate-180" : ""}`} aria-hidden />Esta semana ({week.length})
          </button>
          {showWeek && (
            <ul className="mt-2 grid gap-1 text-sm" aria-label="Cumplen esta semana">
              {week.map((c) => <li key={c.id} className="flex justify-between"><span>{c.name}</span><span className="tnum text-muted">{c.birth_day} {MONTHS[c.birth_month - 1]}</span></li>)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
