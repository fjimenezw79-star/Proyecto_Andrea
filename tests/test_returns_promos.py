"""Etapa 8: devoluciones de piezas vendidas en promoción."""
import uuid

from server.db import session
from server.models import AuditLog
from tests.test_sales_promos import mochila, promo, sale  # noqa: F401


def give_back(admin, s, qty=1, **kw):
    body = {"id": str(uuid.uuid4()), "reason": "No le quedó", "refund_method": "card",
            "items": [{"sale_item_id": s["items"][0]["id"], "qty": qty}], **kw}
    return admin.post(f"/api/sales/{s['id']}/returns", json=body)


def test_no_return_promo_blocked(admin, mochila):  # noqa: F811
    p = promo(admin, kind="two_for_one", percent=None, name="2x1 mochilas")
    s = admin.post("/api/sales", json=sale(mochila, p["id"], 38900, qty=2)).get_json()["sale"]
    r = give_back(admin, s)
    assert r.status_code == 403
    assert r.get_json()["message"] == "Esta pieza se vendió en 2x1 mochilas y no tiene devolución."
    assert r.get_json()["code"] == "no_returns"


def test_no_return_promo_authorized_refunds_half(app, admin, mochila):  # noqa: F811
    p = promo(admin, kind="two_for_one", percent=None, name="2x1 mochilas")
    s = admin.post("/api/sales", json=sale(mochila, p["id"], 38900, qty=2)).get_json()["sale"]
    r = give_back(admin, s, authorize_no_return=True)
    assert r.status_code == 201, r.get_json()
    assert r.get_json()["return"]["refund_cents"] == 19450
    with app.app_context():
        a = session.query(AuditLog).filter(AuditLog.action == "Autorizó devolución sin devolución").one()
        assert "2x1 mochilas" in a.detail


def test_percent_promo_returns_normally(admin, mochila):  # noqa: F811
    p = promo(admin)
    s = admin.post("/api/sales", json=sale(mochila, p["id"], 5835)).get_json()["sale"]
    r = give_back(admin, s)
    assert r.status_code == 201 and r.get_json()["return"]["refund_cents"] == 33065


def test_sale_items_say_if_no_returns(admin, mochila):  # noqa: F811
    p = promo(admin, kind="two_for_one", percent=None, name="2x1 mochilas")
    s = admin.post("/api/sales", json=sale(mochila, p["id"], 38900, qty=2)).get_json()["sale"]
    assert s["items"][0]["no_returns"] is True
