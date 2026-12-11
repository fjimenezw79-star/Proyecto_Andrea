"""Etapa 8: puntos configurables, canje al cobrar y niveles."""
import uuid
from datetime import datetime, timedelta

from server.db import session
from server.models import AuditLog, Client, Sale
from tests.test_offline import hdr


def set_points(app, cid, n):
    with app.app_context():
        session.get(Client, cid).points = n
        session.commit()


def points(admin, cid):
    return admin.get(f"/api/clients/{cid}").get_json()["client"]["points"]


def body(vid, cid, total, redeem=0, qty=1, discount=0, sid=None):
    return {"id": sid or str(uuid.uuid4()), "client_id": cid, "points_redeemed": redeem, "discount_cents": discount,
            "items": [{"variant_id": vid, "qty": qty}], "payments": [{"method": "card", "amount_cents": total}]}


def test_points_follow_settings(admin, v1, client_id):
    assert admin.put("/api/settings", json={"points_per_pesos": 5}).status_code == 200
    admin.post("/api/sales", json=body(v1, client_id, 35000))
    assert points(admin, client_id) == 70  # $350 / $5
    assert admin.put("/api/settings", json={"points_per_pesos": 0}).status_code == 400
    s = admin.get("/api/settings").get_json()["settings"]
    assert s["point_value_cents"] == 10 and s["points_min_redeem"] == 100
    assert s["level_silver_cents"] == 300000 and s["level_gold_cents"] == 800000
    assert "{nombre}" in s["birthday_message"]


def test_redeem_points_discount(app, admin, v1, client_id):
    set_points(app, client_id, 600)
    r = admin.post("/api/sales", json=body(v1, client_id, 30000, redeem=500))
    assert r.status_code == 201, r.get_json()
    s = r.get_json()["sale"]
    assert s["total_cents"] == 30000 and s["points_redeemed"] == 500 and s["points_discount_cents"] == 5000
    assert s["points_earned"] == 30 and s["client_points"] == 130
    assert points(admin, client_id) == 600 - 500 + 30  # gana sobre lo pagado ($300)
    with app.app_context():
        assert session.get(Sale, s["id"]).points_value_cents == 10


def test_redeem_below_minimum_rejected_live(app, admin, v1, client_id):
    set_points(app, client_id, 600)
    r = admin.post("/api/sales", json=body(v1, client_id, 34500, redeem=50))
    assert r.status_code == 400 and r.get_json()["field"] == "points_redeemed"
    assert "100" in r.get_json()["message"]


def test_redeem_more_than_balance_rejected_live(app, admin, v1, client_id):
    set_points(app, client_id, 200)
    r = admin.post("/api/sales", json=body(v1, client_id, 30000, redeem=500))
    assert r.status_code == 400 and r.get_json()["message"] == "El cliente tiene 200 puntos."
    assert points(admin, client_id) == 200
    r = admin.post("/api/sales", json=body(v1, None, 30000, redeem=500))
    assert r.status_code == 400 and r.get_json()["field"] == "points_redeemed"
    # los puntos no pueden valer más que lo que falta por pagar
    set_points(app, client_id, 5000)
    assert admin.post("/api/sales", json=body(v1, client_id, 0, redeem=3600)).status_code == 400


def test_offline_points_shortfall_accepted(app, seller, admin, v1, client_id):
    set_points(app, client_id, 200)  # canjeó en otro dispositivo; la tablet creía que tenía 600
    r = seller.post("/api/sales", json=body(v1, client_id, 30000, redeem=500), headers=hdr("op-points-0001"))
    assert r.status_code == 201, r.get_json()
    s = r.get_json()["sale"]
    assert s["total_cents"] == 30000 and s["points_redeemed"] == 200 and s["points_discount_cents"] == 2000
    assert s["discount_cents"] == 5000 and "Puntos insuficientes al sincronizar" in s["note"]
    assert points(admin, client_id) == 30
    with app.app_context():
        a = session.query(AuditLog).filter(AuditLog.action == "Puntos insuficientes al sincronizar").one()
        assert "300" in a.detail and a.offline


def test_redeem_not_in_seller_limit(app, seller, v1, client_id):
    set_points(app, client_id, 1000)
    # $350: 10% del vendedor = $35; puntos $100 aparte
    r = seller.post("/api/sales", json=body(v1, client_id, 35000 - 3500 - 10000, redeem=1000, discount=3500))
    assert r.status_code == 201, r.get_json()


def test_cancel_returns_points(app, admin, v1, client_id):
    set_points(app, client_id, 600)
    s = admin.post("/api/sales", json=body(v1, client_id, 30000, redeem=500)).get_json()["sale"]
    assert points(admin, client_id) == 130
    admin.post(f"/api/sales/{s['id']}/cancel", json={"reason": "error"})
    assert points(admin, client_id) == 600


def test_return_returns_redeemed_points_proportionally(app, admin, v1, client_id):
    set_points(app, client_id, 1000)
    # 2 × $350 = $700 − 1000 pts ($100) = $600 pagados; gana 60
    s = admin.post("/api/sales", json=body(v1, client_id, 60000, redeem=1000, qty=2)).get_json()["sale"]
    assert points(admin, client_id) == 60
    r = admin.post(f"/api/sales/{s['id']}/returns", json={"id": str(uuid.uuid4()), "reason": "talla", "refund_method": "card",
                                                         "items": [{"sale_item_id": s["items"][0]["id"], "qty": 1}]})
    assert r.status_code == 201 and r.get_json()["return"]["refund_cents"] == 30000
    assert points(admin, client_id) == 60 - 30 + 500


def test_level_thresholds(app, admin, v1, v2, client_id):
    c = admin.get(f"/api/clients/{client_id}").get_json()["client"]
    assert c["level"] == "Bronce" and c["spent_12m_cents"] == 0
    admin.put("/api/settings", json={"level_silver_cents": 50000, "level_gold_cents": 100000})
    admin.post("/api/sales", json=body(v1, client_id, 70000, qty=2))
    c = admin.get(f"/api/clients/{client_id}").get_json()["client"]
    assert c["level"] == "Plata" and c["spent_12m_cents"] == 70000
    with app.app_context():  # una compra de hace más de un año no cuenta
        old = Sale(id=str(uuid.uuid4()), folio=999, created_at=datetime.now() - timedelta(days=400), user_id=1,
                   client_id=client_id, subtotal_cents=900000, discount_cents=0, total_cents=900000, status="paid")
        session.add(old)
        session.commit()
    assert admin.get(f"/api/clients/{client_id}").get_json()["client"]["level"] == "Plata"
    admin.post("/api/sales", json=body(v2, client_id, 38000, qty=2))
    assert admin.get(f"/api/clients/{client_id}").get_json()["client"]["level"] == "Oro"
    assert admin.put("/api/settings", json={"level_gold_cents": 1000}).status_code == 400  # Oro menor que Plata


def test_client_birthday_and_marketing(seller, client_id):
    r = seller.patch(f"/api/clients/{client_id}", json={"birth_day": 29, "birth_month": 2, "marketing_ok": False})
    assert r.status_code == 200, r.get_json()
    c = r.get_json()["client"]
    assert c["birth_day"] == 29 and c["birth_month"] == 2 and c["birth_year"] is None and c["marketing_ok"] is False
    assert seller.patch(f"/api/clients/{client_id}", json={"birth_day": 31, "birth_month": 4}).status_code == 400
    assert seller.patch(f"/api/clients/{client_id}", json={"birth_day": 5, "birth_month": 13}).status_code == 400
    assert seller.patch(f"/api/clients/{client_id}", json={"birth_day": None, "birth_month": None}).status_code == 200


def test_create_client_with_birthday(seller):
    r = seller.post("/api/clients", json={"name": "Rosa", "phone": "4737654321", "birth_day": 12, "birth_month": 12,
                                          "birth_year": 1990, "marketing_ok": True})
    c = r.get_json()["client"]
    assert r.status_code == 201 and (c["birth_day"], c["birth_month"], c["birth_year"]) == (12, 12, 1990)
    assert seller.post("/api/clients", json={"name": "X", "phone": "4730000000", "birth_day": 30, "birth_month": 2}).status_code == 400
