"""Revisión final de la etapa 8: ventas de la cola recién hechas, puntos al devolver y valor del punto."""
from datetime import datetime, timedelta

from server.db import session
from server.models import AuditLog
from tests.test_loyalty import body, points, set_points
from tests.test_offline import hdr
from tests.test_sales_promos import TODAY, mochila, promo, sale  # noqa: F401 (fixture)


def test_fresh_queued_sale_keeps_tablet_promo_across_midnight(app, admin, seller, mochila):
    # se cobró a las 23:59:55 con una promoción que terminaba ese día y la cola subió 5 s después
    p = promo(admin, starts_on=(TODAY - timedelta(days=3)).isoformat(), ends_on=(TODAY - timedelta(days=1)).isoformat())
    when = datetime.now().replace(microsecond=0) - timedelta(seconds=5)
    r = seller.post("/api/sales", json=sale(mochila, p["id"], 5835), headers=hdr("op-fresh-0001", when))
    assert r.status_code == 201, r.get_json()
    assert r.get_json()["sale"]["total_cents"] == 33065


def test_fresh_queued_sale_accepts_points_shortfall(app, seller, admin, v1, client_id):
    set_points(app, client_id, 200)
    when = datetime.now().replace(microsecond=0) - timedelta(seconds=5)
    r = seller.post("/api/sales", json=body(v1, client_id, 30000, redeem=500), headers=hdr("op-fresh-0002", when))
    assert r.status_code == 201, r.get_json()
    assert r.get_json()["sale"]["points_redeemed"] == 200


def test_return_of_sale_paid_only_with_points_gives_points_back(app, admin, v1, client_id):   # v1: $350
    set_points(app, client_id, 5000)
    r = admin.post("/api/sales", json={**body(v1, client_id, 0, redeem=3500), "payments": []})
    assert r.status_code == 201, r.get_json()
    s = r.get_json()["sale"]
    assert s["total_cents"] == 0 and points(admin, client_id) == 1500
    iid = admin.get(f"/api/sales/{s['id']}").get_json()["sale"]["items"][0]["id"]
    rr = admin.post(f"/api/sales/{s['id']}/returns", json={"items": [{"sale_item_id": iid, "qty": 1}], "refund_method": "cash", "reason": "x"})
    assert rr.status_code == 201, rr.get_json()
    assert points(admin, client_id) == 5000


def test_queued_sale_uses_tablet_point_value(app, seller, admin, v1, client_id):
    set_points(app, client_id, 1000)
    assert admin.put("/api/settings", json={"point_value_cents": 20}).status_code == 200  # cambió sin que la tablet supiera
    b = {**body(v1, client_id, 30000, redeem=500), "point_value_cents": 10}   # la tablet cobró 500 pts × 10¢ = $50
    r = seller.post("/api/sales", json=b, headers=hdr("op-value-0001"))
    assert r.status_code == 201, r.get_json()
    s = r.get_json()["sale"]
    assert s["total_cents"] == 30000 and s["points_discount_cents"] == 5000
    with app.app_context():
        assert session.query(AuditLog).filter(AuditLog.action == "Valor del punto distinto al sincronizar").count() == 1
