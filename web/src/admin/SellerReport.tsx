import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../lib/api";
import { formatMoney } from "../lib/money";
import { Modal } from "../ui/Dialog";

export type SellerRow = {
  user_id: number | "online"; name: string; sales_count: number; sales_cents: number; returns_count: number;
  returns_cents: number; net_cents: number; pieces: number; avg_ticket_cents: number;
};
type Detail = {
  seller: SellerRow;
  sales: { id: string; folio: number; created_at: string; total_cents: number; pieces: number }[];
  returns: { id: string; sale_folio: number; created_at: string; reason: string; refund_cents: number; pieces: number; authorized_by: string }[];
};

const when = (s: string) => new Date(s).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const th = "px-4 py-2.5";
const num = "tnum px-4 py-2.5 text-right";

function SellerDetail({ row, range, onClose }: { row: SellerRow; range: [string, string]; onClose: () => void }) {
  const q = useQuery({ queryKey: ["seller", row.user_id, ...range], queryFn: () => api<Detail>(`/api/reports/seller/${row.user_id}?from=${range[0]}&to=${range[1]}`) });
  const d = q.data;
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={row.name} wide>
      {!d ? <p className="text-muted">Cargando…</p> : (
        <div className="grid gap-6">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {([["Ventas", formatMoney(d.seller.sales_cents)], ["Devoluciones", formatMoney(d.seller.returns_cents)], ["Neto", formatMoney(d.seller.net_cents)], ["Ticket promedio", formatMoney(d.seller.avg_ticket_cents)]] as const).map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-surface p-3"><dt className="text-sm text-muted">{k}</dt><dd className="tnum text-lg font-bold">{v}</dd></div>
            ))}
          </dl>
          <section aria-labelledby="h-sd-ret">
            <h3 id="h-sd-ret" className="mb-2 text-lg font-bold">Devoluciones ({d.returns.length})</h3>
            {d.returns.length === 0 ? <p className="text-muted">Sin devoluciones en este periodo.</p> : (
              <div tabIndex={0} className="overflow-x-auto rounded-2xl border border-line">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <caption className="sr-only">Devoluciones de {row.name}</caption>
                  <thead className="bg-surface text-muted"><tr><th className={th}>Venta</th><th className={th}>Fecha</th><th className={th}>Motivo</th><th className={th}>Autorizó</th><th className={`${th} text-right`}>Devuelto</th></tr></thead>
                  <tbody>{d.returns.map((r) => <tr key={r.id} className="border-t border-line"><td className="px-4 py-2.5 font-semibold">#{r.sale_folio}</td><td className="px-4 py-2.5">{when(r.created_at)}</td><td className="px-4 py-2.5">{r.reason || "—"}</td><td className="px-4 py-2.5">{r.authorized_by}</td><td className={num}>{formatMoney(r.refund_cents)}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </section>
          <section aria-labelledby="h-sd-sales">
            <h3 id="h-sd-sales" className="mb-2 text-lg font-bold">Ventas ({d.sales.length})</h3>
            <div tabIndex={0} className="max-h-72 overflow-y-auto rounded-2xl border border-line">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Ventas de {row.name}</caption>
                <thead className="bg-surface text-muted"><tr><th className={th}>Folio</th><th className={th}>Fecha</th><th className={`${th} text-right`}>Piezas</th><th className={`${th} text-right`}>Total</th></tr></thead>
                <tbody>
                  {d.sales.map((s) => <tr key={s.id} className="border-t border-line"><td className="px-4 py-2.5 font-semibold">#{s.folio}</td><td className="px-4 py-2.5">{when(s.created_at)}</td><td className={num}>{s.pieces}</td><td className={num}>{formatMoney(s.total_cents)}</td></tr>)}
                  {d.sales.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-muted">Sin ventas en este periodo.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </Modal>
  );
}

/** Tabla "Por vendedor": la devolución cuenta contra quien hizo la venta. Tocar un nombre abre el detalle. */
export function SellerReport({ rows, range }: { rows: SellerRow[]; range: [string, string] }) {
  const [open, setOpen] = useState<SellerRow | null>(null);
  return (
    <>
      <div tabIndex={0} className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[720px] text-left" data-testid="by-seller">
          <caption className="sr-only">Ventas y devoluciones por vendedor</caption>
          <thead className="bg-surface text-sm text-muted"><tr><th className={th}>Vendedor</th><th className={`${th} text-right`}>Ventas</th><th className={`${th} text-right`}>Importe</th><th className={`${th} text-right`}>Devoluciones</th><th className={`${th} text-right`}>Neto</th><th className={`${th} text-right`}>Piezas</th><th className={`${th} text-right`}>Ticket promedio</th></tr></thead>
          <tbody>
            {rows.map((x) => (
              <tr key={String(x.user_id)} className="border-t border-line">
                <td className="px-4 py-2.5"><button className="font-semibold underline decoration-line underline-offset-4 hover:decoration-current" onClick={() => setOpen(x)}>{x.name}</button></td>
                <td className={num}>{x.sales_count}</td>
                <td className={num}>{formatMoney(x.sales_cents)}</td>
                <td className={num}>{x.returns_count > 0 ? `${x.returns_count} · −${formatMoney(x.returns_cents)}` : "0"}</td>
                <td className={`${num} font-bold`}>{formatMoney(x.net_cents)}</td>
                <td className={num}>{x.pieces}</td>
                <td className={num}>{formatMoney(x.avg_ticket_cents)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-muted">Sin ventas en este periodo.</td></tr>}
          </tbody>
        </table>
      </div>
      {open && <SellerDetail row={open} range={range} onClose={() => setOpen(null)} />}
    </>
  );
}
