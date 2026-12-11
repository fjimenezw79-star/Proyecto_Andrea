import { useState } from "react";
import { equivalenceText } from "../lib/loyalty";
import { parsePesos } from "../lib/money";
import type { BusinessSettings } from "../lib/settings";
import { Button } from "../ui/Button";
import { Field } from "../ui/Input";

const SUGGESTED = { points_per_pesos: 10, point_value_cents: 10, points_min_redeem: 100 } as const;

/** Configuración → Clientes frecuentes: equivalencia de puntos (sugerida, editable), niveles y felicitación. */
export function LoyaltySettings({ form, set, errors }: { form: BusinessSettings; set: (k: keyof BusinessSettings, v: string | number | boolean) => void; errors: Record<string, string> }) {
  const [valueText, setValueText] = useState((form.point_value_cents / 100).toFixed(2));
  const digits = (v: string) => Number(v.replace(/\D/g, "") || 0);
  const ok = form.points_per_pesos > 0 && form.point_value_cents > 0;

  function suggested() {
    set("points_per_pesos", SUGGESTED.points_per_pesos);
    set("point_value_cents", SUGGESTED.point_value_cents);
    set("points_min_redeem", SUGGESTED.points_min_redeem);
    setValueText((SUGGESTED.point_value_cents / 100).toFixed(2));
  }

  return (
    <>
      <p className="rounded-2xl bg-ok/10 px-4 py-3 font-semibold" data-testid="equivalence" aria-live="polite">
        {ok ? equivalenceText(form) : "Escribe cuántos pesos dan un punto y cuánto vale cada punto."}
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Pesos de compra por punto" inputMode="numeric" value={String(form.points_per_pesos || "")} onChange={(e) => set("points_per_pesos", digits(e.target.value))} error={errors.points_per_pesos} hint="Sugerido: 10 (1 punto por cada $10)" />
        <Field label="Valor de cada punto" inputMode="decimal" value={valueText} onChange={(e) => { setValueText(e.target.value); const c = parsePesos(e.target.value); set("point_value_cents", c ?? 0); }} error={errors.point_value_cents} hint="Sugerido: $0.10 (100 puntos = $10)" />
        <Field label="Mínimo para canjear" inputMode="numeric" value={String(form.points_min_redeem)} onChange={(e) => set("points_min_redeem", digits(e.target.value))} error={errors.points_min_redeem} hint="Sugerido: 100 puntos" />
      </div>
      <Button type="button" variant="ghost" className="justify-self-start" onClick={suggested}>Usar valores sugeridos</Button>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nivel Plata desde (compras en 12 meses)" inputMode="numeric" value={String(Math.round(form.level_silver_cents / 100))} onChange={(e) => set("level_silver_cents", digits(e.target.value) * 100)} error={errors.level_silver_cents} hint="En pesos. Sugerido: $3,000" />
        <Field label="Nivel Oro desde (compras en 12 meses)" inputMode="numeric" value={String(Math.round(form.level_gold_cents / 100))} onChange={(e) => set("level_gold_cents", digits(e.target.value) * 100)} error={errors.level_gold_cents} hint="En pesos. Sugerido: $8,000" />
      </div>
      <label className="grid gap-1.5 text-sm font-semibold">
        Mensaje de cumpleaños
        <textarea value={form.birthday_message} maxLength={500} rows={3} onChange={(e) => set("birthday_message", e.target.value)} aria-invalid={errors.birthday_message ? true : undefined} className="rounded-xl border border-line bg-paper px-3.5 py-2.5 text-base font-normal" />
        <span className="font-normal text-muted">Puedes usar {"{nombre}"}, {"{puntos}"} y {"{negocio}"}. Se abre WhatsApp con el mensaje listo; no tiene costo.</span>
        {errors.birthday_message && <span className="font-normal text-danger">{errors.birthday_message}</span>}
      </label>
    </>
  );
}
