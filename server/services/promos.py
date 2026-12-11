"""Promociones automáticas: cálculo puro, idéntico a web/src/lib/promos.ts (misma tabla de pruebas)."""
from __future__ import annotations

from datetime import date


def active_on(p: dict, day: date) -> bool:
    """La promoción aplica ese día: encendida, dentro de fechas (inclusivas) y en un día de la semana marcado."""
    if not p.get("active"):
        return False
    if not (date.fromisoformat(str(p["starts_on"])) <= day <= date.fromisoformat(str(p["ends_on"]))):
        return False
    return bool(int(p.get("weekdays", 127)) >> day.weekday() & 1)


def _covers(p: dict, line: dict) -> bool:
    if p["scope"] == "all":
        return True
    if p["scope"] == "category":
        return line.get("category_id") is not None and line.get("category_id") == p.get("category_id")
    return line["product_id"] == p.get("product_id")


def discount_for(p: dict, line: dict) -> int:
    price, qty = int(line["price_cents"]), int(line["qty"])
    if p["kind"] == "two_for_one":
        return (qty // 2) * price
    return price * qty * int(p.get("percent") or 0) // 100


def apply_promos(lines: list[dict], promos: list[dict], day: date) -> list[dict]:
    """Una promoción por renglón: la de mayor descuento; empate → la de id menor."""
    live = sorted((p for p in promos if active_on(p, day)), key=lambda p: p["id"])
    out = []
    for line in lines:
        best, best_d = None, 0
        for p in live:
            if _covers(p, line):
                d = discount_for(p, line)
                if d > best_d:
                    best, best_d = p, d
        out.append({"key": line["key"], "promotion_id": best["id"] if best else None, "promo_discount_cents": best_d})
    return out


def promo_dict(p) -> dict:
    return {"id": p.id, "name": p.name, "kind": p.kind, "percent": p.percent, "scope": p.scope,
            "category_id": p.category_id, "product_id": p.product_id, "starts_on": p.starts_on.isoformat(),
            "ends_on": p.ends_on.isoformat(), "weekdays": p.weekdays, "active": p.active, "no_returns": p.no_returns}


# ---------- Administración (API) ----------

from datetime import timedelta  # noqa: E402

from ..api_util import ValidationError, strict_int  # noqa: E402
from ..db import begin_write, session  # noqa: E402
from ..models import Category, Product, Promotion  # noqa: E402

KINDS = ("percent", "two_for_one")
SCOPES = ("all", "category", "product")
LOOKAHEAD_DAYS = 60


class NotFound(Exception):
    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


def _date(v, field: str) -> date:
    try:
        return date.fromisoformat(str(v))
    except ValueError:
        raise ValidationError("Fecha no válida (usa AAAA-MM-DD).", field) from None


def _apply(p: Promotion, d: dict, creating: bool) -> None:
    if creating or "name" in d:
        name = str(d.get("name") or "").strip()
        if not name:
            raise ValidationError("Escribe un nombre para la promoción.", "name")
        p.name = name[:80]
    if creating or "kind" in d:
        if d.get("kind") not in KINDS:
            raise ValidationError("Elige el tipo: descuento o 2x1.", "kind")
        p.kind = d["kind"]
    if "percent" in d or creating:
        p.percent = None if d.get("percent") in (None, "") else strict_int(d.get("percent"), "percent", 0, 100)
    if p.kind == "percent":
        if p.percent is None or not 1 <= p.percent <= 90:
            raise ValidationError("El descuento va de 1% a 90%.", "percent")
    else:
        p.percent = None
    if creating or "scope" in d:
        if d.get("scope", "all") not in SCOPES:
            raise ValidationError("Alcance no válido.", "scope")
        p.scope = d.get("scope", "all")
    for key in ("category_id", "product_id"):
        if key in d or creating:
            v = d.get(key)
            setattr(p, key, None if v in (None, "") else strict_int(v, key, 1))
    if p.scope == "category":
        if not p.category_id or not session.get(Category, p.category_id):
            raise ValidationError("Elige el departamento.", "category_id")
        p.product_id = None
    elif p.scope == "product":
        if not p.product_id or not session.get(Product, p.product_id):
            raise ValidationError("Elige el producto.", "product_id")
        p.category_id = None
    else:
        p.category_id = p.product_id = None
    if creating or "starts_on" in d:
        p.starts_on = _date(d.get("starts_on"), "starts_on")
    if creating or "ends_on" in d:
        p.ends_on = _date(d.get("ends_on"), "ends_on")
    if p.ends_on < p.starts_on:
        raise ValidationError("La fecha final no puede ser antes del inicio.", "ends_on")
    if creating or "weekdays" in d:
        w = strict_int(d.get("weekdays", 127), "weekdays", 0, 127)
        if w == 0:
            raise ValidationError("Elige al menos un día de la semana.", "weekdays")
        p.weekdays = w
    if "active" in d:
        p.active = bool(d["active"])
    if "no_returns" in d:
        p.no_returns = bool(d["no_returns"])
    elif creating:
        p.no_returns = p.kind == "two_for_one"


def create(data: dict) -> Promotion:
    p = Promotion(active=True)
    _apply(p, data, True)
    begin_write()
    try:
        session.add(p)
        session.commit()
        return p
    except Exception:
        session.rollback()
        raise


def update(promo_id: int, data: dict) -> Promotion:
    p = session.get(Promotion, promo_id)
    if not p:
        raise NotFound("La promoción no existe.")
    try:
        _apply(p, data, False)
        begin_write()
        session.commit()
        return p
    except Exception:
        session.rollback()
        raise


def list_all() -> list[Promotion]:
    return session.query(Promotion).order_by(Promotion.starts_on.desc(), Promotion.id.desc()).all()


def current(today: date | None = None) -> list[Promotion]:
    """Vigentes hoy o que empiezan pronto: la tablet las guarda para cobrar sin señal."""
    today = today or date.today()
    return (session.query(Promotion)
            .filter(Promotion.active.is_(True), Promotion.ends_on >= today,
                    Promotion.starts_on <= today + timedelta(days=LOOKAHEAD_DAYS))
            .order_by(Promotion.starts_on, Promotion.id).all())


def current_hits(variants: list, day: date | None = None) -> list[dict]:
    """Promoción de hoy para cada (variante, cantidad); agrega el nombre para mostrarlo."""
    rules = {p.id: p for p in session.query(Promotion)}
    calc = [{"key": str(i), "product_id": v.product_id, "category_id": v.product.category_id, "price_cents": v.price_cents,
             "qty": qty} for i, (v, qty) in enumerate(variants)]
    out = apply_promos(calc, [promo_dict(p) for p in rules.values()], day or date.today())
    for h in out:
        p = rules.get(h["promotion_id"])
        h["promotion_name"] = p.name if p else None
        h["label"] = (f"{p.name} −{p.percent}%" if p.kind == "percent" else f"{p.name} · 2x1") if p else None
    return out
