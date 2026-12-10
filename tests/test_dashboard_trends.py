from datetime import date


def test_dashboard_trends_empty(admin):
    d = admin.get("/api/dashboard").get_json()
    assert len(d["daily"]) == 30
    assert all(x["net_cents"] == 0 for x in d["daily"])
    assert d["daily"][-1]["date"] == date.today().isoformat()
    assert d["top"] == [] and d["by_category"] == []
    assert d["today_prev_cents"] == 0 and d["month_prev_cents"] == 0


def test_dashboard_trends_with_sale(admin, v1):
    r = admin.post("/api/sales", json={"id": "33333333-0000-4000-8000-000000000001", "items": [{"variant_id": v1, "qty": 1}],
                                       "payments": [{"method": "card", "amount_cents": 35000}]})
    assert r.status_code == 201, r.get_json()
    d = admin.get("/api/dashboard").get_json()
    assert d["daily"][-1]["net_cents"] == 35000
    assert d["top"][0]["qty"] == 1 and d["top"][0]["name"]
    assert "thumb_url" in d["top"][0]
    assert d["by_category"][0]["net_cents"] == 35000


def test_dashboard_top_groups_variants_of_one_product(admin, cat_id, jpeg):
    from tests.conftest import post_product
    p = post_product(admin, {"name": "Blusa lino", "category_id": cat_id, "variants": [
        {"attrs": {"Talla": "S"}, "price_cents": 30000, "cost_cents": 15000},
        {"attrs": {"Talla": "M"}, "price_cents": 30000, "cost_cents": 15000}]}, [(jpeg(), "a.jpg")]).get_json()["product"]
    s, m = (v["id"] for v in p["variants"])
    admin.post("/api/inventory/entries", json={"items": [{"variant_id": s, "qty": 5}, {"variant_id": m, "qty": 5}], "note": "Inicial"})
    r = admin.post("/api/sales", json={"id": "33333333-0000-4000-8000-000000000002",
                                       "items": [{"variant_id": s, "qty": 2}, {"variant_id": m, "qty": 1}],
                                       "payments": [{"method": "card", "amount_cents": 90000}]})
    assert r.status_code == 201, r.get_json()
    top = admin.get("/api/dashboard").get_json()["top"]
    assert [(t["product_id"], t["name"], t["qty"]) for t in top] == [(p["id"], "Blusa lino", 3)]
