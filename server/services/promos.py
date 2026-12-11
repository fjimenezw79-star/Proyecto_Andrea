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
