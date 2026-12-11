"""Etapa 8: meta del día (una sola para toda la tienda) y el aporte de cada quien."""
import json

from tests.test_returns import ret, sell
from tests.test_store import _pending, public  # noqa: F401


def test_goal_sums_all_sellers_and_online_minus_returns(admin, seller, public, v1, v2):  # noqa: F811
    sell(seller, v1, 1, 35000)                  # vendedor: $350, 1 pieza
    s = sell(admin, v2, 2, 38000)               # admin: $380, 2 piezas
    o = _pending(public, admin, v1, 1)          # pedido en línea cobrado: $350
    admin.post(f"/api/online-orders/{o['id']}/confirm", json={})
    admin.post(f"/api/online-orders/{o['id']}/charge", json={"payments": [{"method": "card", "amount_cents": 35000}]})
    ret(admin, s, 1)                            # devolución de 1 botella: −$190
    g = seller.get("/api/dashboard/goal").get_json()
    assert g["sales_cents"] == 35000 + 38000 + 35000 - 19000
    assert g["pieces"] == 1 + 2 + 1 - 1 and g["tickets"] == 3
    assert (g["goal_sales_cents"], g["goal_pieces"], g["goal_clients"]) == (600000, 25, 12)


def test_goal_mine_only_own(admin, seller, v1, v2):
    sell(seller, v1, 1, 35000)
    sell(admin, v2, 1, 19000)
    assert seller.get("/api/dashboard/goal").get_json()["mine"] == {"sales_cents": 35000, "tickets": 1}
    assert admin.get("/api/dashboard/goal").get_json()["mine"] == {"sales_cents": 19000, "tickets": 1}


def test_goal_has_no_cost_fields(seller, v1):
    sell(seller, v1, 1, 35000)
    txt = json.dumps(seller.get("/api/dashboard/goal").get_json())
    assert "cost" not in txt and "profit" not in txt


def test_goal_settings(admin, seller):
    assert admin.put("/api/settings", json={"goal_sales_cents": 0, "goal_pieces": 0, "goal_clients": 0}).status_code == 200
    g = seller.get("/api/dashboard/goal").get_json()
    assert (g["goal_sales_cents"], g["goal_pieces"], g["goal_clients"]) == (0, 0, 0)
    assert admin.put("/api/settings", json={"goal_pieces": -1}).status_code == 400
