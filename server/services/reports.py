"""Reportes: ventas netas, utilidad, gastos y lo más vendido; panel con alertas."""
from __future__ import annotations

import csv
import io
from collections import defaultdict
from datetime import date, datetime, timedelta

from sqlalchemy import func

from ..db import session
from ..models import (Category, Client, Expense, Layaway, LayawayPayment, Product, Promotion, Return, ReturnItem, Sale, SaleItem,
                      SalePayment, User, Variant)
from .returns import line_values


def _range(start: date, end: date):
    return datetime.combine(start, datetime.min.time()), datetime.combine(end, datetime.max.time())


def _names() -> dict[int, str]:
    return {u.id: (u.full_name or u.username) for u in session.query(User).all()}


def summary(start: date, end: date) -> dict:
    a, b = _range(start, end)
    sales = session.query(Sale).filter(Sale.status == "paid", Sale.created_at.between(a, b)).all()
    returns = session.query(Return).filter(Return.created_at.between(a, b)).all()
    sales_cents = sum(s.total_cents for s in sales)
    returns_cents = sum(r.refund_cents for r in returns)
    cost = sum(it.unit_cost_cents * it.qty for s in sales for it in s.items)
    cats = {c.id: c.name for c in session.query(Category).all()}
    by_cat: dict[str, int] = defaultdict(int)
    top: dict[int, dict] = {}
    daily: dict[str, int] = defaultdict(int)
    by_promo: dict[int, dict] = {}
    for s in sales:
        daily[s.created_at.date().isoformat()] += s.total_cents
        vals = line_values(s)
        for it in s.items:
            p = it.variant.product
            by_cat[cats.get(p.category_id, "Sin categoría")] += vals[it.id]
            t = top.setdefault(it.variant_id, {"variant_id": it.variant_id, "product_id": p.id, "sku": it.variant.sku,
                                               "name": p.name, "qty": 0, "amount_cents": 0})
            t["qty"] += it.qty
            t["amount_cents"] += vals[it.id]
            if it.promotion_id:
                g = by_promo.setdefault(it.promotion_id, {"promotion_id": it.promotion_id, "pieces": 0, "net_cents": 0,
                                                          "discount_cents": 0})
                g["pieces"] += it.qty
                g["net_cents"] += vals[it.id]
                g["discount_cents"] += it.promo_discount_cents or 0
    for r in returns:
        daily[r.created_at.date().isoformat()] -= r.refund_cents
        for ri in r.items:
            si = session.get(SaleItem, ri.sale_item_id)
            cost -= si.unit_cost_cents * ri.qty
            p = si.variant.product
            by_cat[cats.get(p.category_id, "Sin categoría")] -= ri.refund_cents
            if si.promotion_id in by_promo:
                by_promo[si.promotion_id]["pieces"] -= ri.qty
                by_promo[si.promotion_id]["net_cents"] -= ri.refund_cents
            if si.variant_id in top:
                top[si.variant_id]["qty"] -= ri.qty
                top[si.variant_id]["amount_cents"] -= ri.refund_cents
    expenses_cents = int(session.query(func.coalesce(func.sum(Expense.amount_cents), 0))
                         .filter(Expense.day.between(start, end)).scalar())
    net = sales_cents - returns_cents
    gross = net - cost
    by_method = {"cash": 0, "card": 0, "transfer": 0, "credit": 0}
    for p in (session.query(SalePayment).join(Sale, Sale.id == SalePayment.sale_id)
              .filter(Sale.status == "paid", Sale.created_at.between(a, b))):
        by_method[p.method] += p.amount_cents
    for p in session.query(LayawayPayment).filter(LayawayPayment.created_at.between(a, b)):
        by_method[p.method] += p.amount_cents
    names = _names()
    days, d = [], start
    while d <= end and len(days) < 400:
        days.append({"date": d.isoformat(), "net_cents": daily.get(d.isoformat(), 0)})
        d += timedelta(days=1)
    tickets = len(sales)
    return {
        "summary": {"sales_cents": sales_cents, "returns_cents": returns_cents, "net_cents": net, "cost_cents": cost,
                    "gross_profit_cents": gross, "expenses_cents": expenses_cents, "net_profit_cents": gross - expenses_cents,
                    "tickets": tickets, "avg_ticket_cents": sales_cents // tickets if tickets else 0},
        "by_method": by_method,
        "by_category": sorted(({"category": k, "net_cents": v} for k, v in by_cat.items() if v), key=lambda x: -x["net_cents"]),
        "by_seller": _seller_rows(sales, returns, names),
        "top_products": sorted((t for t in top.values() if t["qty"] > 0), key=lambda x: (-x["qty"], -x["amount_cents"]))[:10],
        "top_by_product": _by_product(top.values()),
        "daily": days,
        "by_promotion": sorted(({"promotion_id": k, "name": (session.get(Promotion, k).name if session.get(Promotion, k) else "?"),
                                 **{f: g[f] for f in ("pieces", "net_cents", "discount_cents")}} for k, g in by_promo.items()),
                               key=lambda x: -x["discount_cents"]),
    }


ONLINE = "online"


def _seller_key(sale: Sale):
    return ONLINE if sale.source == "online" else sale.user_id


def _seller_rows(sales, returns, names: dict[int, str]) -> list[dict]:
    """Una fila por vendedor; la devolución se carga a quien hizo la venta original."""
    rows: dict = {}

    def row(k):
        return rows.setdefault(k, {"user_id": k, "name": "Tienda en línea" if k == ONLINE else names.get(k, "?"),
                                   "sales_count": 0, "sales_cents": 0, "returns_count": 0, "returns_cents": 0,
                                   "net_cents": 0, "pieces": 0, "avg_ticket_cents": 0})
    for s in sales:
        g = row(_seller_key(s))
        g["sales_count"] += 1
        g["sales_cents"] += s.total_cents
        g["pieces"] += sum(it.qty for it in s.items)
    for r in returns:
        sold = session.get(Sale, r.sale_id)
        if not sold:
            continue
        g = row(_seller_key(sold))
        g["returns_count"] += 1
        g["returns_cents"] += r.refund_cents
        g["pieces"] -= sum(ri.qty for ri in r.items)
    for g in rows.values():
        g["net_cents"] = g["sales_cents"] - g["returns_cents"]
        g["avg_ticket_cents"] = g["sales_cents"] // g["sales_count"] if g["sales_count"] else 0
    return sorted(rows.values(), key=lambda x: -x["net_cents"])


def seller_detail(key, start: date, end: date) -> dict | None:
    """Ventas y devoluciones de un vendedor (o de la tienda en línea) en el periodo; sin costos."""
    names = _names()
    if key != ONLINE and key not in names:
        return None
    a, b = _range(start, end)
    sales = [s for s in session.query(Sale).filter(Sale.status == "paid", Sale.created_at.between(a, b))
             .order_by(Sale.created_at) if _seller_key(s) == key]
    returns = [r for r in session.query(Return).filter(Return.created_at.between(a, b)).order_by(Return.created_at)
               if (sold := session.get(Sale, r.sale_id)) and _seller_key(sold) == key]
    rows = _seller_rows(sales, returns, names)
    seller = rows[0] if rows else {"user_id": key, "name": "Tienda en línea" if key == ONLINE else names[key],
                                   "sales_count": 0, "sales_cents": 0, "returns_count": 0, "returns_cents": 0,
                                   "net_cents": 0, "pieces": 0, "avg_ticket_cents": 0}
    return {
        "seller": seller,
        "sales": [{"id": s.id, "folio": s.folio, "created_at": s.created_at.isoformat(timespec="minutes"),
                   "total_cents": s.total_cents, "pieces": sum(it.qty for it in s.items)} for s in sales],
        "returns": [{"id": r.id, "sale_id": r.sale_id, "sale_folio": session.get(Sale, r.sale_id).folio,
                     "created_at": r.created_at.isoformat(timespec="minutes"), "reason": r.reason,
                     "refund_cents": r.refund_cents, "pieces": sum(ri.qty for ri in r.items),
                     "authorized_by": names.get(r.user_id, "?")} for r in returns],
    }


def _by_product(rows) -> list[dict]:
    """Lo más vendido sumando todas las tallas/colores de cada producto."""
    out: dict[int, dict] = {}
    for t in rows:
        g = out.setdefault(t["product_id"], {"product_id": t["product_id"], "name": t["name"], "qty": 0, "amount_cents": 0})
        g["qty"] += t["qty"]
        g["amount_cents"] += t["amount_cents"]
    return sorted((g for g in out.values() if g["qty"] > 0), key=lambda x: (-x["qty"], -x["amount_cents"]))[:10]


def _cell(v):
    """Evita que Excel interprete un nombre como fórmula (=, +, -, @)."""
    return "'" + v if isinstance(v, str) and v[:1] in ("=", "+", "-", "@", "\t", "\r") else v


def sales_csv(start: date, end: date) -> str:
    a, b = _range(start, end)
    names = _names()
    clients = {c.id: c.name for c in session.query(Client).all()}
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Fecha", "Folio", "Vendedor", "Cliente", "Código", "Producto", "Piezas", "Precio", "Descuento", "Total"])
    for s in (session.query(Sale).filter(Sale.status == "paid", Sale.created_at.between(a, b)).order_by(Sale.created_at)):
        vals = line_values(s)
        for it in s.items:
            w.writerow([s.created_at.strftime("%Y-%m-%d %H:%M"), s.folio, _cell(names.get(s.user_id, "")),
                        _cell(clients.get(s.client_id, "")), it.variant.sku, _cell(it.variant.product.name), it.qty, f"{it.unit_price_cents / 100:.2f}",
                        f"{(it.unit_price_cents * it.qty - vals[it.id]) / 100:.2f}", f"{vals[it.id] / 100:.2f}"])
    return "﻿" + out.getvalue()


def dashboard(is_admin: bool, low_stock_threshold: int) -> dict:
    today = date.today()
    t = summary(today, today)["summary"]
    month = summary(today.replace(day=1), today)
    m = month["summary"]
    due = (session.query(Layaway).filter(Layaway.status == "pending", Layaway.deadline <= today + timedelta(days=7))
           .order_by(Layaway.deadline).limit(20).all())
    since = datetime.now() - timedelta(days=30)
    sold = dict(session.query(SaleItem.variant_id, func.sum(SaleItem.qty)).join(Sale, Sale.id == SaleItem.sale_id)
                .filter(Sale.status == "paid", Sale.created_at >= since).group_by(SaleItem.variant_id).all())
    returned = dict(session.query(SaleItem.variant_id, func.sum(ReturnItem.qty)).join(ReturnItem, ReturnItem.sale_item_id == SaleItem.id)
                    .join(Return, Return.id == ReturnItem.return_id).filter(Return.created_at >= since)
                    .group_by(SaleItem.variant_id).all())
    depletion = []
    for vid, qty in sold.items():
        qty = int(qty) - int(returned.get(vid, 0))
        v = session.get(Variant, vid)
        if qty <= 0 or not v or not v.active or v.stock <= 0:
            continue
        days_left = int(v.stock * 30 // qty)
        if days_left < 15:
            depletion.append({"variant_id": v.id, "sku": v.sku, "name": v.product.name, "stock": v.stock,
                              "sold_30d": qty, "days_left": days_left})
    low = (session.query(Variant).join(Product).filter(Variant.active.is_(True), Product.active.is_(True),
                                                        Variant.stock <= low_stock_threshold)
           .order_by(Variant.stock).limit(20).all())
    out = {
        "today_cents": t["net_cents"], "today_tickets": t["tickets"], "month_cents": m["net_cents"],
        "layaways_due": [{"id": l.id, "folio": l.folio, "client_name": l.client.name, "deadline": l.deadline.isoformat(),
                          "days_left": (l.deadline - today).days, "balance_cents": l.total_cents - l.paid_cents} for l in due],
        "low_stock": [{"variant_id": v.id, "product_id": v.product_id, "sku": v.sku, "name": v.product.name, "stock": v.stock} for v in low],
        "depletion": sorted(depletion, key=lambda x: x["days_left"]),
    }
    # Tendencias para el panel: 30 días, comparaciones, departamentos y lo más vendido (con foto).
    last30 = summary(today - timedelta(days=29), today)
    week_ago = today - timedelta(days=7)
    prev_month_end = today.replace(day=1) - timedelta(days=1)
    prev_month_day = prev_month_end.replace(day=min(today.day, prev_month_end.day))
    out["daily"] = last30["daily"]
    out["today_prev_cents"] = summary(week_ago, week_ago)["summary"]["net_cents"]
    out["month_prev_cents"] = summary(prev_month_end.replace(day=1), prev_month_day)["summary"]["net_cents"]
    out["by_category"] = month["by_category"]
    top = []
    for t in last30["top_by_product"][:5]:
        prod = session.get(Product, t["product_id"])
        photo = prod.photos[0] if prod and prod.photos else None
        top.append({"product_id": t["product_id"], "name": t["name"], "qty": t["qty"],
                    "thumb_url": f"/uploads/{photo.thumb_filename}" if photo else None})
    out["top"] = top
    if is_admin:
        out["month_profit_cents"] = m["gross_profit_cents"]
        out["month_net_profit_cents"] = m["net_profit_cents"]
    return out


def goal(user_id: int) -> dict:
    """Meta del día: ventas netas, piezas netas y tickets de toda la tienda (ventas, pedidos en línea y apartados
    liquidados), más el aporte de quien consulta. Sin costos ni utilidades: la ve cualquier usuario."""
    from ..blueprints.settings import get_settings

    a, b = _range(date.today(), date.today())
    sales = session.query(Sale).filter(Sale.status == "paid", Sale.created_at.between(a, b)).all()
    returns = session.query(Return).filter(Return.created_at.between(a, b)).all()
    mine = [s for s in sales if s.user_id == user_id]
    back = {r.id: r.refund_cents for r in returns}
    my_back = sum(r.refund_cents for r in returns if (s := session.get(Sale, r.sale_id)) and s.user_id == user_id)
    pieces = sum(it.qty for s in sales for it in s.items) - sum(ri.qty for r in returns for ri in r.items)
    cfg = get_settings()
    return {"sales_cents": sum(s.total_cents for s in sales) - sum(back.values()), "pieces": pieces, "tickets": len(sales),
            "goal_sales_cents": cfg["goal_sales_cents"], "goal_pieces": cfg["goal_pieces"], "goal_clients": cfg["goal_clients"],
            "mine": {"sales_cents": sum(s.total_cents for s in mine) - my_back, "tickets": len(mine)}}
