import type { BusinessSettings } from "../lib/settings";
import { SEASON_LABEL, SEASONS, type SeasonMode } from "../lib/season";
import { Field } from "../ui/Input";

type Set = (k: keyof BusinessSettings, v: BusinessSettings[keyof BusinessSettings]) => void;
const digits = (v: string) => Number(v.replace(/\D/g, "") || 0);

/** Configuración → Meta del día (una sola para toda la tienda). */
export function GoalSettings({ form, set, errors }: { form: BusinessSettings; set: Set; errors: Record<string, string> }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label="Ventas del día" inputMode="numeric" value={String(Math.round(form.goal_sales_cents / 100))} onChange={(e) => set("goal_sales_cents", digits(e.target.value) * 100)} error={errors.goal_sales_cents} hint="En pesos. 0 la apaga." />
      <Field label="Piezas del día" inputMode="numeric" value={String(form.goal_pieces)} onChange={(e) => set("goal_pieces", digits(e.target.value))} error={errors.goal_pieces} hint="0 la apaga." />
      <Field label="Clientes (ventas) del día" inputMode="numeric" value={String(form.goal_clients)} onChange={(e) => set("goal_clients", digits(e.target.value))} error={errors.goal_clients} hint="0 la apaga." />
    </div>
  );
}

/** Configuración → Apariencia: temas de temporada y adornos. */
export function AppearanceSettings({ form, set, errors }: { form: BusinessSettings; set: Set; errors: Record<string, string> }) {
  const range = (s: (typeof SEASONS)[number], i: 0 | 1, v: string) => {
    const r: [string, string] = [...form.season_dates[s]];
    r[i] = v;
    set("season_dates", { ...form.season_dates, [s]: r });
  };
  return (
    <>
      <label className="grid max-w-sm gap-1.5 text-sm font-semibold">
        Tema de temporada
        <select value={form.season_mode} onChange={(e) => set("season_mode", e.target.value as SeasonMode)} className="min-h-11 rounded-xl border border-line bg-paper px-3 text-base font-normal">
          <option value="auto">Automático por fecha</option>
          <option value="off">Apagado (siempre azul)</option>
          {SEASONS.map((s) => <option key={s} value={s}>Siempre {SEASON_LABEL[s]}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="size-5" checked={form.season_decor} onChange={(e) => set("season_decor", e.target.checked)} />
        Adornos que caen en el Panel y la entrada (nunca en Vender)
      </label>
      <div className="grid gap-3" role="group" aria-label="Fechas de cada temporada">
        <p className="text-sm text-muted">Fechas en formato MM-DD (mes-día). Se usan en modo automático.</p>
        {SEASONS.map((s) => (
          <div key={s} className="grid gap-3 sm:grid-cols-[1fr_8rem_8rem] sm:items-end">
            <span className="font-semibold">{SEASON_LABEL[s]}</span>
            <Field label={`${SEASON_LABEL[s]}: inicio`} value={form.season_dates[s][0]} maxLength={5} onChange={(e) => range(s, 0, e.target.value)} />
            <Field label={`${SEASON_LABEL[s]}: fin`} value={form.season_dates[s][1]} maxLength={5} onChange={(e) => range(s, 1, e.target.value)} />
          </div>
        ))}
        {errors.season_dates && <p className="text-sm text-danger">{errors.season_dates}</p>}
      </div>
    </>
  );
}
