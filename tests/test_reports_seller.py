"""Reporte por vendedor: ventas, devoluciones (cargadas a quien vendió), neto, piezas y detalle."""
from tests.test_reports import TODAY, sell, summary


def _uid(c):
    return c.get("/api/auth/me").get_json()["user"]["id"]


def _return(c, sale, qty=1, reason="No le quedó"):
    iid = c.get(f"/api/sales/{sale['id']}").get_json()["sale"]["items"][0]["id"]
    r = c.post(f"/api/sales/{sale['id']}/returns", json={"items": [{"sale_item_id": iid, "qty": qty}],
                                                        "refund_method": "card", "reason": reason})
    assert r.status_code == 201, r.get_json()


def test_by_seller_counts_returns_against_original_seller(admin, seller, v1):   # v1: $350
    sell(seller, v1)
    s2 = sell(seller, v1)                                # v1 tiene 3 piezas
    sell(admin, v1)
    _return(admin, s2)                                   # la devuelve el admin, pero cuenta para el vendedor
    rows = {r["name"]: r for r in summary(admin)["by_seller"]}
    v = next(r for r in rows.values() if r["user_id"] == _uid(seller))
    assert (v["sales_count"], v["sales_cents"], v["returns_count"], v["returns_cents"]) == (2, 70000, 1, 35000)
    assert (v["net_cents"], v["pieces"], v["avg_ticket_cents"]) == (35000, 1, 35000)
    a = rows["Administrador"]
    assert (a["sales_count"], a["returns_count"], a["net_cents"], a["pieces"]) == (1, 0, 35000, 1)


def test_seller_detail_lists_sales_and_returns(admin, seller, v1):
    s = sell(seller, v1)
    _return(admin, s, reason="Talla equivocada")
    uid = _uid(seller)
    r = admin.get(f"/api/reports/seller/{uid}?from={TODAY}&to={TODAY}")
    assert r.status_code == 200, r.get_json()
    d = r.get_json()
    assert d["seller"]["user_id"] == uid and d["seller"]["returns_count"] == 1
    assert [x["folio"] for x in d["sales"]] == [s["folio"]]
    ret = d["returns"][0]
    assert ret["sale_folio"] == s["folio"] and ret["reason"] == "Talla equivocada"
    assert ret["authorized_by"] == "Administrador" and ret["refund_cents"] == 35000


def test_seller_gets_403(seller):
    assert seller.get(f"/api/reports/seller/{_uid(seller)}").status_code == 403


def test_detail_has_no_costs(admin, seller, v1):
    sell(seller, v1)
    body = admin.get(f"/api/reports/seller/{_uid(seller)}").get_data(as_text=True)
    assert "cost" not in body and "profit" not in body


def test_unknown_seller_is_404(admin):
    assert admin.get("/api/reports/seller/9999").status_code == 404
