"""Ventas: carrito con varias piezas, pagos mixtos, descuentos por rol y cancelación."""
from __future__ import annotations

import re
import uuid
from datetime import date, datetime

from flask import current_app
from sqlalchemy import func, update
from sqlalchemy.exc import IntegrityError

from ..api_util import ConflictError, ValidationError, strict_int
from ..db import begin_write, session
from ..models import AuditLog, Client, Promotion, Return, Sale, SaleItem, SalePayment, User, Variant
from ..offline import event_time, is_offline, queued_time
from . import payments as pay
from .inventory import InsufficientStock, move

ID_RE = re.compile(r"^[A-Za-z0-9-]{8,36}$")


class NotFound(Exception):
    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class NotAllowed(Exception):
    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class PromosChanged(Exception):
    """Venta en vivo cuyo carrito trae promociones distintas a las de hoy: no se guarda nada (409)."""
    def __init__(self, lines: list[dict]):
        super().__init__("Las promociones cambiaron; revisa el total.")
        self.message = "Las promociones cambiaron; revisa el total."
        self.lines = lines


def _int(value, field: str, minimum: int | None = None) -> int:
    return strict_int(value, field, minimum)


def _variant_label(v: Variant) -> str:
    attrs = ", ".join(v.attrs.values()) if v.attrs else ""
    return f"{v.product.name} ({attrs})" if attrs else v.product.name


def _points(total_cents: int) -> int:
    from ..blueprints.settings import loyalty_settings
    return max(0, total_cents) // (loyalty_settings()["points_per_pesos"] * 100)


def _redeem(payload: dict, client_id: str | None, total: int, user, sale_id: str) -> tuple[int, int, int, int, str]:
    """Canje de puntos. Devuelve (puntos canjeados, descuento por puntos, valor del punto, diferencia sin puntos, nota).
    En vivo se rechaza si no alcanzan; una venta sin señal nunca se rechaza: se canjean los que haya y la
    diferencia queda como descuento con nota y alerta en la bitácora."""
    from ..blueprints.settings import loyalty_settings

    n = _int(payload.get("points_redeemed") or 0, "points_redeemed", 0)
    if not n:
        return 0, 0, 0, 0, ""
    if not client_id:
        raise ValidationError("Elige al cliente para usar sus puntos.", "points_redeemed")
    cfg = loyalty_settings()
    value = cfg["point_value_cents"]
    offline = is_offline() or queued_time() is not None
    claimed = payload.get("point_value_cents")
    if offline and isinstance(claimed, int) and not isinstance(claimed, bool) and 1 <= claimed <= 10_000 and claimed != value:
        # la tablet cobró con el valor que tenía guardado: se respeta lo cobrado y queda la alerta
        session.add(AuditLog(user_id=user.id, action="Valor del punto distinto al sincronizar", entity_id=sale_id,
                             detail=f"La tablet usó {claimed}¢ por punto; el valor vigente es {value}¢"[:300],
                             offline=True, client_time=event_time()))
        value = claimed
    if n * value > total:
        raise ValidationError("Los puntos valen más que lo que falta por pagar.", "points_redeemed")
    if n < cfg["points_min_redeem"] and not offline:
        raise ValidationError(f"Se canjean desde {cfg['points_min_redeem']} puntos.", "points_redeemed")
    res = session.execute(update(Client).where(Client.id == client_id, Client.points >= n)
                          .values(points=Client.points - n).execution_options(synchronize_session="fetch"))
    if res.rowcount == 1:
        return n, n * value, value, 0, ""
    c = session.get(Client, client_id)
    have = c.points if c else 0
    if not offline:
        raise ValidationError(f"El cliente tiene {have} puntos.", "points_redeemed")
    c.points = 0
    missing = n - have
    session.add(AuditLog(user_id=user.id, action="Puntos insuficientes al sincronizar", entity_id=sale_id,
                         detail=f"{c.name if c else 'Cliente'}: se cobraron {n} puntos y tenía {have}; faltaron {missing}"[:300],
                         offline=True, client_time=event_time()))
    return have, have * value, value, missing * value, "Puntos insuficientes al sincronizar"


def _next_folio() -> int:
    return (session.query(func.max(Sale.folio)).scalar() or 0) + 1


def parse_items(raw_items) -> list:
    if not isinstance(raw_items, list) or not all(isinstance(it, dict) for it in raw_items):
        raise ValidationError("Lista de productos no válida.", "items")
    if not raw_items:
        raise ValidationError("Agrega al menos un producto.", "items")
    return raw_items


def _promo_claims(raw_items: list) -> list[tuple[int | None, int]]:
    """Lo que la tablet calculó por renglón: (promotion_id, promo_discount_cents)."""
    out = []
    for it in raw_items:
        pid = it.get("promotion_id")
        pid = None if pid in (None, "") else _int(pid, "promotion_id", 1)
        out.append((pid, _int(it.get("promo_discount_cents") or 0, "promo_discount_cents", 0)))
    return out


def _resolve_promos(variants: list[tuple[Variant, int]], raw_items: list, sale_id: str | None) -> list[tuple[int | None, int]]:
    """Promoción de cada renglón. En vivo: la del servidor (si la tablet trae otra → 409).
    Sin señal: se respeta lo que cobró la tablet (validado) y una diferencia queda como alerta en la bitácora."""
    from .promos import apply_promos, promo_dict

    claims = _promo_claims(raw_items)
    queued = queued_time()
    day = (queued or event_time()).date()
    calc = [{"key": str(i), "product_id": v.product_id, "category_id": v.product.category_id, "price_cents": v.price_cents,
             "qty": qty} for i, (v, qty) in enumerate(variants)]
    server = [(h["promotion_id"], h["promo_discount_cents"])
              for h in apply_promos(calc, [promo_dict(p) for p in session.query(Promotion)], day)]
    norm = [(pid if d else None, d) for pid, d in claims]
    if norm == server:
        return server
    if not is_offline() and queued is None:
        raise PromosChanged([{"variant_id": v.id, "promotion_id": pid, "promo_discount_cents": d}
                             for (v, _), (pid, d) in zip(variants, server)])
    for (v, qty), (pid, d) in zip(variants, norm):
        if d > v.price_cents * qty:
            raise ValidationError("El descuento de la promoción no puede ser mayor que el precio.", "promo_discount_cents")
        if d and (pid is None or not session.get(Promotion, pid)):
            raise ValidationError("La promoción del renglón no existe.", "promotion_id")
    diff = sum(d for _, d in norm) - sum(d for _, d in server)
    session.add(AuditLog(user_id=current_user_id(), action="Promoción distinta al sincronizar", entity_id=sale_id,
                         detail=f"Diferencia ${abs(diff) / 100:,.2f} " + ("de más descuento" if diff > 0 else "de menos descuento"),
                         offline=True, client_time=queued or event_time()))
    return norm


def current_user_id() -> int | None:
    from flask_login import current_user
    try:
        return current_user.id if current_user.is_authenticated else None
    except Exception:
        return None


def price_lines(raw_items: list, general_discount, user, promos: bool = False, sale_id: str | None = None):
    """Precios del momento, promociones, descuentos y tope del vendedor.
    Devuelve (renglones, subtotal, descuento, total); cada renglón es (variante, cantidad, descuento total del renglón,
    promotion_id, descuento de la promoción). Orden: promoción → descuento del renglón → descuento general."""
    variants = []
    for it in raw_items:
        v = session.get(Variant, _int(it.get("variant_id"), "variant_id"))
        if not v or not v.active:
            raise ValidationError("Uno de los productos ya no existe.", "items")
        variants.append((v, _int(it.get("qty"), "qty", 1)))
    hits = _resolve_promos(variants, raw_items, sale_id) if promos else [(None, 0)] * len(variants)
    lines, subtotal, manual, promo_total = [], 0, 0, 0
    for (v, qty), it, (pid, pd) in zip(variants, raw_items, hits):
        disc = _int(it.get("discount_cents", 0), "discount_cents", 0)
        gross = v.price_cents * qty
        if disc > gross - pd:
            raise ValidationError("El descuento no puede ser mayor que el precio.", "discount_cents")
        lines.append((v, qty, disc + pd, pid, pd))
        subtotal += gross
        manual += disc
        promo_total += pd
    manual += _int(general_discount or 0, "discount_cents", 0)
    discount = manual + promo_total
    if discount > subtotal:
        raise ValidationError("El descuento no puede ser mayor que el total.", "discount_cents")
    # el tope del vendedor se mide sobre lo que queda después de las promociones
    if user.role == "seller" and manual * 100 > (subtotal - promo_total) * current_app.config["SELLER_MAX_DISCOUNT_PCT"]:
        raise NotAllowed("Ese descuento necesita autorización del administrador.")
    return lines, subtotal, discount, subtotal - discount


def points_for(total_cents: int) -> int:
    return _points(total_cents)


def label_insufficient(e: InsufficientStock, v: Variant) -> InsufficientStock:
    return _with_label(e, v)


def create_sale(payload: dict, user) -> Sale:
    sale_id = str(payload.get("id") or uuid.uuid4())
    if not ID_RE.match(sale_id):
        raise ValidationError("Identificador de venta no válido.", "id")
    existing = session.get(Sale, sale_id)
    if existing:
        return existing

    raw_items = parse_items(payload.get("items") or [])
    client_id = payload.get("client_id") or None
    if client_id and not session.get(Client, client_id):
        raise ValidationError("El cliente no existe.", "client_id")

    begin_write()
    try:
        existing = session.get(Sale, sale_id)  # otra petición con el mismo id pudo ganar la carrera
        if existing:
            return existing
        lines, subtotal, discount, total = price_lines(raw_items, payload.get("discount_cents", 0), user, promos=True,
                                                       sale_id=sale_id)
        redeemed, points_disc, point_value, shortfall, points_note = _redeem(payload, client_id, total, user, sale_id)
        discount += points_disc + shortfall
        total -= points_disc + shortfall

        parsed = pay.parse(payload.get("payments"), total, client_id)
        cash_session_id = pay.apply(parsed, client_id=client_id, user_id=user.id)

        sale = Sale(id=sale_id, folio=_next_folio(), created_at=event_time(), user_id=user.id, client_id=client_id, subtotal_cents=subtotal,
                    discount_cents=discount, total_cents=total, status="paid",
                    points_redeemed=redeemed, points_discount_cents=points_disc, points_value_cents=point_value,
                    note=" · ".join(x for x in (str(payload.get("note") or "").strip(), points_note) if x)[:500])
        session.add(sale)
        session.flush()
        for v, qty, disc, pid, pd in lines:
            try:
                move(v.id, -qty, "sale", user.id, ref_type="sale", ref_id=sale_id, allow_negative=is_offline())
            except InsufficientStock as e:
                raise _with_label(e, v) from None
            session.add(SaleItem(sale_id=sale_id, variant_id=v.id, qty=qty, unit_price_cents=v.price_cents,
                                 unit_cost_cents=v.cost_cents, discount_cents=disc, promotion_id=pid,
                                 promo_discount_cents=pd))
        for p in parsed:
            session.add(SalePayment(sale_id=sale_id, method=p.method, amount_cents=p.amount_cents,
                                    received_cents=p.received_cents,
                                    cash_session_id=cash_session_id))
        if client_id:
            session.execute(update(Client).where(Client.id == client_id).values(points=Client.points + _points(total))
                            .execution_options(synchronize_session="fetch"))
        session.commit()
        return sale
    except IntegrityError:
        session.rollback()
        existing = session.get(Sale, sale_id)
        if existing:
            return existing
        raise
    except Exception:
        session.rollback()
        raise


def _with_label(e: InsufficientStock, v: Variant) -> InsufficientStock:
    err = InsufficientStock(v.id, e.available)
    err.message = f"No hay suficientes piezas de {_variant_label(v)}. Quedan {e.available}."
    err.args = (err.message,)
    return err


def cancel_sale(sale_id: str, user, reason: str) -> Sale:
    if user.role != "admin":
        raise NotAllowed("Solo el administrador puede cancelar ventas.")
    reason = (reason or "").strip()
    if not reason:
        raise ValidationError("Escribe el motivo de la cancelación.", "reason")
    sale = session.get(Sale, sale_id)
    if not sale:
        raise NotFound("La venta no existe.")
    begin_write()
    try:
        sale = session.get(Sale, sale_id)
        if sale.status == "cancelled":
            raise ConflictError("Esta venta ya estaba cancelada.")
        if sale.source == "layaway":
            raise ConflictError("Esta venta viene de un apartado liquidado; registra una devolución de piezas.")
        if session.query(Return).filter(Return.sale_id == sale.id).first():
            raise ConflictError("Esta venta ya tiene devoluciones; registra la devolución de las piezas restantes.")
        for it in sale.items:
            move(it.variant_id, it.qty, "sale_cancel", user.id, reason, ref_type="sale", ref_id=sale.id)
        if sale.client_id:
            c = session.get(Client, sale.client_id)
            c.points = max(0, c.points - _points(sale.total_cents)) + (sale.points_redeemed or 0)
            c.credit_cents += sum(p.amount_cents for p in sale.payments if p.method == "credit")
        if any(p.method == "cash" for p in sale.payments):
            from .cash import current_or_auto
            sale.cancel_cash_session_id = current_or_auto(user.id)  # el efectivo sale de la caja de hoy
        sale.status = "cancelled"
        sale.cancelled_at = datetime.now().replace(microsecond=0)
        sale.cancelled_by = user.id
        sale.cancel_reason = reason[:500]
        session.commit()
    except Exception:
        session.rollback()
        raise
    return sale


def get_sale(sale_id: str) -> Sale:
    sale = session.get(Sale, sale_id)
    if not sale:
        raise NotFound("La venta no existe.")
    return sale


def list_sales(day: date) -> list[Sale]:
    start = datetime.combine(day, datetime.min.time())
    end = datetime.combine(day, datetime.max.time())
    return session.query(Sale).filter(Sale.created_at.between(start, end)).order_by(Sale.folio.desc()).all()


def _returned(sale_item_id: int) -> int:
    from .returns import returned_qty
    return returned_qty(sale_item_id)


def _promo_name(pid: int | None) -> str | None:
    p = session.get(Promotion, pid) if pid else None
    return p.name if p else None


def _promo_no_returns(pid: int | None) -> bool:
    p = session.get(Promotion, pid) if pid else None
    return bool(p and p.no_returns)


def sale_dict(s: Sale, with_cost: bool) -> dict:
    items = []
    for it in s.items:
        d = {"id": it.id, "returned_qty": _returned(it.id), "variant_id": it.variant_id, "sku": it.variant.sku, "name": it.variant.product.name,
             "attrs": it.variant.attrs or {}, "qty": it.qty, "unit_price_cents": it.unit_price_cents,
             "discount_cents": it.discount_cents, "promotion_id": it.promotion_id,
             "promo_discount_cents": it.promo_discount_cents or 0,
             "promotion_name": _promo_name(it.promotion_id), "no_returns": _promo_no_returns(it.promotion_id)}
        if with_cost:
            d["unit_cost_cents"] = it.unit_cost_cents
        items.append(d)
    pays = [{"method": p.method, "amount_cents": p.amount_cents, "received_cents": p.received_cents} for p in s.payments]
    change = sum((p.received_cents or 0) - p.amount_cents for p in s.payments if p.method == "cash")
    seller = session.get(User, s.user_id)
    client = session.get(Client, s.client_id) if s.client_id else None
    return {"id": s.id, "folio": s.folio, "status": s.status, "user_id": s.user_id, "client_id": s.client_id,
            "points_redeemed": s.points_redeemed or 0, "points_discount_cents": s.points_discount_cents or 0,
            "points_earned": _points(s.total_cents) if s.client_id and s.status == "paid" else 0,
            "client_points": client.points if client else None,
            "user_name": (seller.full_name or seller.username) if seller else None,
            "client_name": client.name if client else None, "client_phone": client.phone if client else None,
            "subtotal_cents": s.subtotal_cents, "discount_cents": s.discount_cents, "total_cents": s.total_cents,
            "change_cents": change, "shipping_cents": s.shipping_cents or 0, "note": s.note, "created_at": s.created_at.isoformat(),
            "cancel_reason": s.cancel_reason or None, "items": items, "payments": pays, "source": s.source,
            "fully_returned": bool(items) and all(i["returned_qty"] >= i["qty"] for i in items),
            "returns": [{"id": r.id, "refund_cents": r.refund_cents, "refund_method": r.refund_method, "reason": r.reason,
                         "created_at": r.created_at.isoformat()}
                        for r in session.query(Return).filter(Return.sale_id == s.id).order_by(Return.created_at)]}
