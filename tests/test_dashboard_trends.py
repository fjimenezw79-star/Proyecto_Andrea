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
