// Mensajes por WhatsApp sin costo: se abre wa.me con el texto listo y la persona lo envía.

/** Enlace a un celular de México. 10 dígitos → +52; "52…" no se duplica; "521…" (formato viejo) se corrige. Si no es válido, null. */
export function waLink(phone: string, text: string): string | null {
  let d = (phone ?? "").replace(/\D/g, "");
  if (d.length === 13 && d.startsWith("521")) d = `52${d.slice(3)}`;
  if (d.length === 10) d = `52${d}`;
  if (d.length !== 12 || !d.startsWith("52")) return null;
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}

/** Cambia {nombre}, {puntos} y {negocio} por sus valores. */
export function fillTemplate(tpl: string, v: { nombre: string; puntos: number; negocio: string }): string {
  return tpl.replaceAll("{nombre}", v.nombre).replaceAll("{puntos}", v.puntos.toLocaleString("es-MX")).replaceAll("{negocio}", v.negocio);
}
