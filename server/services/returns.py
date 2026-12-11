"""Devoluciones parciales: reembolso de lo pagado por esas piezas, regreso de stock y resta de puntos."""
from __future__ import annotations

import re
import uuid

from sqlalchemy import func

from ..api_util import ConflictError, ValidationError, strict_int
from ..db import begin_write, session
from ..models import AuditLog, Client, Promotion, Return, ReturnItem, Sale, SaleItem
from . import payments as pay
from .inventory import move
from .sales import NotAllowed, NotFound, points_for

ID_RE = re.compile(r"^[A-Za-z0-9-]{8,36}$")
REFUND_METHODS = {"cash", "card", "transfer", "credit"}


class NoReturns(NotAllowed):
    """La pieza se vendió en una promoción "No se aceptan devoluciones" y nadie la autorizó."""


def no_returns_promo(it: SaleItem) -> Promotion | None:
    p = session.get(Promotion, it.promotion_id) if it.promotion_id else None
    return p if p and p.no_returns else None


def returned_qty(sale_item_id: int) -> int:
    return int(session.query(func.coalesce(func.sum(ReturnItem.qty), 0))
               .filter(ReturnItem.sale_item_id == sale_item_id).scalar())


def line_values(sale: Sale) -> dict[int, int]:
    """Lo pagado por cada renglón: precio − descuento del renglón − su parte del descuento general."""
    nets = {it.id: it.unit_price_cents * it.qty - it.discount_cents for it in sale.items}
    general = sale.discount_cents - sum(it.discount_cents for it in sale.items)
    base = sum(nets.values())
    if general <= 0 or base <= 0:
        return nets
    return {k: v - (general * v) // base for k, v in nets.items()}


def create_return(sale_id: str, payload: dict, user) -> Return:
    if user.role != "admin":
        raise NotAllowed("Solo el administrador puede registrar devoluciones.")
    rid = str(payload.get("id") or uuid.uuid4())
    if not ID_RE.match(rid):
        raise ValidationError("Identificador no válido.", "id")
    reason = str(payload.get("reason") or "").strip()
    if not reason:
        raise ValidationError("Escribe el motivo de la devolución.", "reason")
    method = payload.get("refund_method")
    if method not in REFUND_METHODS:
        raise ValidationError("Elige cómo se devuelve el dinero.", "refund_method")
    raw = payload.get("items")
    if not isinstance(raw, list) or not raw or not all(isinstance(x, dict) for x in raw):
        raise ValidationError("Elige qué piezas se devuelven.", "items")
    begin_write()
    try:
        prev = session.get(Return, rid)
        if prev:
            if prev.sale_id != sale_id:
                raise ConflictError("Ese identificador ya se usó en otra devolución.")
            return prev
        sale = session.get(Sale, sale_id)
        if not sale:
            raise NotFound("La venta no existe.")
        if sale.status == "cancelled":
            raise ConflictError("Esta venta está cancelada; no admite devoluciones.")
        if method == "credit" and not sale.client_id:
            raise ValidationError("Esta venta no tiene cliente; elige otra forma de reembolso.", "refund_method")
        values = line_values(sale)
        by_id = {it.id: it for it in sale.items}
        wanted: dict[int, int] = {}
        for x in raw:
            iid = strict_int(x.get("sale_item_id"), "sale_item_id")
            if iid not in by_id:
                raise ValidationError("Esa pieza no pertenece a la venta.", "items")
            wanted[iid] = wanted.get(iid, 0) + strict_int(x.get("qty"), "qty", 1)
        rows, refund = [], 0
        for iid, qty in wanted.items():
            it = by_id[iid]
            left = it.qty - returned_qty(it.id)
            if qty > left:
                raise ValidationError(f"Solo quedan {left} piezas por devolver de {it.variant.product.name}.", "items")
            blocked = no_returns_promo(it)
            if blocked and payload.get("authorize_no_return") is not True:
                raise NoReturns(f"Esta pieza se vendió en {blocked.name} y no tiene devolución.")
            amount = values[it.id] * qty // it.qty  # lo pagado por pieza: en 2x1 de 2, la mitad
            rows.append((it, qty, amount))
            if blocked:
                session.add(AuditLog(user_id=user.id, action="Autorizó devolución sin devolución", entity_id=rid,
                                     detail=f"{it.variant.product.name} · {blocked.name}"[:300]))
            refund += amount
        ret = Return(id=rid, sale_id=sale.id, user_id=user.id, reason=reason[:500], refund_method=method,
                     refund_cents=refund, cash_session_id=pay.cash_session_for_out(method, user.id))
        session.add(ret)
        session.flush()
        for it, qty, amount in rows:
            session.add(ReturnItem(return_id=rid, sale_item_id=it.id, qty=qty, refund_cents=amount))
            move(it.variant_id, qty, "return", user.id, reason, ref_type="return", ref_id=rid)
        if sale.client_id:
            c = session.get(Client, sale.client_id)
            already = int(session.query(func.coalesce(func.sum(Return.refund_cents), 0))
                          .filter(Return.sale_id == sale.id, Return.id != rid).scalar())
            before, after = sale.total_cents - already, sale.total_cents - already - refund
            c.points = max(0, c.points - (points_for(before) - points_for(max(0, after))))
            if sale.points_redeemed:  # la parte pagada con puntos regresa como puntos
                if sale.total_cents > 0:
                    back = (sale.points_redeemed * min(sale.total_cents, already + refund) // sale.total_cents
                            - sale.points_redeemed * already // sale.total_cents)
                else:  # pagada toda con puntos: se reparte por piezas devueltas
                    sold = sum(i.qty for i in sale.items)
                    prev = int(session.query(func.coalesce(func.sum(ReturnItem.qty), 0)).join(Return)
                               .filter(Return.sale_id == sale.id, Return.id != rid).scalar())
                    now_ret = prev + sum(q for _, q, _ in rows)
                    back = sale.points_redeemed * min(sold, now_ret) // sold - sale.points_redeemed * prev // sold
                c.points += back
            if method == "credit":
                c.credit_cents += refund
        session.commit()
        return ret
    except Exception:
        session.rollback()
        raise


def return_dict(r: Return) -> dict:
    return {"id": r.id, "sale_id": r.sale_id, "refund_method": r.refund_method, "refund_cents": r.refund_cents,
            "reason": r.reason, "created_at": r.created_at.isoformat(),
            "items": [{"sale_item_id": i.sale_item_id, "qty": i.qty, "refund_cents": i.refund_cents} for i in r.items]}
