"""Etapa 8: promociones automáticas al cobrar, en pedidos en línea y en reportes."""
import uuid
from datetime import date, datetime, timedelta

import pytest

from server.db import session
from server.models import AuditLog, Sale, SaleItem
from tests.conftest import _variant_with_stock
from tests.test_offline import hdr
from tests.test_store import _pending, public  # noqa: F401

TODAY = date.today()


@pytest.fixture()
def mochila(admin, cat_id):
    return _variant_with_stock(admin, cat_id, "Mochila Frozen", 38900, 20000, 10)


def promo(admin, **kw):
    b = {"name": "Regreso a clases", "kind": "percent", "percent": 15, "scope": "all",
         "starts_on": TODAY.isoformat(), "ends_on": (TODAY + timedelta(days=5)).isoformat()}
    b.update(kw)
    r = admin.post("/api/promotions", json=b)
    assert r.status_code == 201, r.get_json()
    return r.get_json()["promotion"]


def sale(vid, pid=None, promo_cents=0, qty=1, total=None, discount=0, line_disc=0, sid=None):
    total = 38900 * qty - promo_cents - discount - line_disc if total is None else total
    return {"id": sid or str(uuid.uuid4()), "discount_cents": discount,
            "items": [{"variant_id": vid, "qty": qty, "promotion_id": pid, "promo_discount_cents": promo_cents,
                       "discount_cents": line_disc}],
            "payments": [{"method": "card", "amount_cents": total}]}


def test_live_sale_applies_promo(app, admin, seller, mochila, cat_id):
    p = promo(admin, scope="category", category_id=cat_id)
    r = seller.post("/api/sales", json=sale(mochila, p["id"], 5835))
    assert r.status_code == 201, r.get_json()
    s = r.get_json()["sale"]
    assert s["total_cents"] == 33065 and s["discount_cents"] == 5835
    it = s["items"][0]
    assert it["promotion_id"] == p["id"] and it["promo_discount_cents"] == 5835 and it["promotion_name"] == "Regreso a clases"
    assert it["discount_cents"] == 5835  # el renglón guarda el total de su descuento (promoción + manual)


def test_live_sale_promo_mismatch_409(app, admin, seller, mochila):
    p = promo(admin)
    r = seller.post("/api/sales", json=sale(mochila))  # la tablet no sabía de la promoción
    assert r.status_code == 409
    body = r.get_json()
    assert body["code"] == "promos_changed" and body["message"] == "Las promociones cambiaron; revisa el total."
    assert body["lines"] == [{"variant_id": mochila, "promotion_id": p["id"], "promo_discount_cents": 5835}]
    with app.app_context():
        assert session.query(Sale).count() == 0
    # al revés: la tablet aplica una promoción que ya no existe hoy
    admin.patch(f"/api/promotions/{p['id']}", json={"active": False})
    r = seller.post("/api/sales", json=sale(mochila, p["id"], 5835))
    assert r.status_code == 409 and r.get_json()["lines"][0]["promo_discount_cents"] == 0


def test_queued_sale_keeps_tablet_promo(app, admin, seller, mochila):
    yesterday = TODAY - timedelta(days=1)
    p = promo(admin, starts_on=(TODAY - timedelta(days=3)).isoformat(), ends_on=yesterday.isoformat())
    when = datetime.combine(TODAY, datetime.min.time()) - timedelta(minutes=1)  # ayer 23:59
    if datetime.now() - when > timedelta(days=7) or when > datetime.now():
        pytest.skip("hora fuera de rango")
    r = seller.post("/api/sales", json=sale(mochila, p["id"], 5835), headers=hdr("op-promo-0001", when))
    assert r.status_code == 201, r.get_json()
    assert r.get_json()["sale"]["total_cents"] == 33065
    with app.app_context():
        assert session.query(AuditLog).filter(AuditLog.action.like("Promoción distinta%")).count() == 0
    # cobró con una promoción que ya terminó: se respeta lo cobrado y queda la alerta
    r = seller.post("/api/sales", json=sale(mochila, p["id"], 5835), headers=hdr("op-promo-0002"))
    assert r.status_code == 201, r.get_json()
    assert r.get_json()["sale"]["total_cents"] == 33065
    with app.app_context():
        a = session.query(AuditLog).filter(AuditLog.action == "Promoción distinta al sincronizar").one()
        assert "$58.35" in a.detail and a.offline


def test_queued_sale_validates_promo_amounts(app, admin, seller, mochila):
    p = promo(admin)
    r = seller.post("/api/sales", json=sale(mochila, p["id"], 38901, total=0), headers=hdr("op-promo-0003"))
    assert r.status_code == 400
    r = seller.post("/api/sales", json=sale(mochila, 9999, 5835), headers=hdr("op-promo-0004"))
    assert r.status_code == 400 and r.get_json()["field"] == "promotion_id"
    r = seller.post("/api/sales", json=sale(mochila, None, 5835), headers=hdr("op-promo-0005"))
    assert r.status_code == 400


def test_seller_limit_ignores_promo(app, admin, seller, mochila):
    promo(admin, percent=50)
    # 50% de 38900 = 19450; queda 19450; el vendedor puede dar hasta 10% de eso = 1945
    r = seller.post("/api/sales", json=sale(mochila, None, 19450, discount=1945) | {})
    assert r.status_code == 409  # sin promotion_id el servidor ve otra promoción
    pid = admin.get("/api/promotions").get_json()["promotions"][0]["id"]
    assert seller.post("/api/sales", json=sale(mochila, pid, 19450, discount=1946)).status_code == 403
    assert seller.post("/api/sales", json=sale(mochila, pid, 19450, discount=1945)).status_code == 201


def test_manual_line_discount_applies_after_promo(app, admin, mochila):
    p = promo(admin, kind="two_for_one", percent=None)
    # 2 piezas: promoción 38900; lo que queda 38900; descuento manual del renglón hasta 38900
    assert admin.post("/api/sales", json=sale(mochila, p["id"], 38900, qty=2, line_disc=38901, total=0)).status_code == 400
    r = admin.post("/api/sales", json=sale(mochila, p["id"], 38900, qty=2, line_disc=900))
    assert r.status_code == 201 and r.get_json()["sale"]["total_cents"] == 38000


def test_layaway_ignores_promos(app, admin, seller, mochila):
    promo(admin)
    from server.models import Client  # noqa: F401
    cid = seller.post("/api/clients", json={"name": "Ana", "phone": "4731234567"}).get_json()["client"]["id"]
    r = seller.post("/api/layaways", json={"id": str(uuid.uuid4()), "client_id": cid,
                                           "items": [{"variant_id": mochila, "qty": 1}],
                                           "payments": [{"method": "cash", "amount_cents": 10000, "received_cents": 10000}]})
    assert r.status_code == 201, r.get_json()
    assert r.get_json()["layaway"]["total_cents"] == 38900


def test_online_order_freezes_promo(app, admin, public, mochila):  # noqa: F811
    p = promo(admin)
    o = _pending(public, admin, mochila, 2)
    assert o["items"][0]["promo_discount_cents"] == 11670 and o["items"][0]["promotion_name"] == "Regreso a clases"
    assert o["subtotal_cents"] == 77800 - 11670
    admin.patch(f"/api/promotions/{p['id']}", json={"active": False})
    assert admin.post(f"/api/online-orders/{o['id']}/confirm", json={}).status_code == 200
    r = admin.post(f"/api/online-orders/{o['id']}/charge", json={"payments": [{"method": "transfer", "amount_cents": 66130}]})
    assert r.status_code == 200, r.get_json()
    s = r.get_json()["sale"]
    assert s["total_cents"] == 66130 and s["subtotal_cents"] == 77800 and s["discount_cents"] == 11670
    assert s["items"][0]["promotion_id"] == p["id"]


def test_store_shows_crossed_price(admin, public, mochila):  # noqa: F811
    from tests.test_store import store_data
    promo(admin)
    d = store_data(public.get("/tienda/").get_data(as_text=True))
    p = next(x for x in d["products"] if x["name"] == "Mochila Frozen")
    assert p["price"] == 33065 and p["was"] == 38900 and p["promo"] == "Regreso a clases −15%"
    assert p["variants"][0]["price"] == 33065 and p["variants"][0]["was"] == 38900


def test_report_by_promotion(app, admin, mochila):
    p = promo(admin)
    admin.post("/api/sales", json=sale(mochila, p["id"], 5835))
    admin.post("/api/sales", json=sale(mochila, p["id"], 11670, qty=2))
    admin.post("/api/promotions", json={"name": "Nada", "kind": "percent", "percent": 5, "scope": "all",
                                        "starts_on": (TODAY + timedelta(days=30)).isoformat(),
                                        "ends_on": (TODAY + timedelta(days=31)).isoformat()})
    rep = admin.get(f"/api/reports/summary?from={TODAY}&to={TODAY}").get_json()
    rows = rep.get("by_promotion") or rep["summary"]["by_promotion"]
    assert rows == [{"promotion_id": p["id"], "name": "Regreso a clases", "pieces": 3,
                     "net_cents": 3 * 38900 - 17505, "discount_cents": 17505}]
