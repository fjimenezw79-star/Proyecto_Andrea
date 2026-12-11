from datetime import date, timedelta

TODAY = date.today()


def body(**kw):
    b = {"name": "Regreso a clases", "kind": "percent", "percent": 15, "scope": "all",
         "starts_on": TODAY.isoformat(), "ends_on": (TODAY + timedelta(days=10)).isoformat(), "weekdays": 127}
    b.update(kw)
    return b


def test_admin_creates_percent_promo(admin, cat_id):
    r = admin.post("/api/promotions", json=body(scope="category", category_id=cat_id))
    assert r.status_code == 201
    p = r.get_json()["promotion"]
    assert p["percent"] == 15 and p["category_id"] == cat_id and p["no_returns"] is False and p["active"] is True
    assert admin.get("/api/promotions").get_json()["promotions"][0]["id"] == p["id"]


def test_two_for_one_defaults_no_returns_true(admin):
    p = admin.post("/api/promotions", json=body(kind="two_for_one", percent=None)).get_json()["promotion"]
    assert p["no_returns"] is True and p["percent"] is None
    p2 = admin.post("/api/promotions", json=body(kind="two_for_one", no_returns=False)).get_json()["promotion"]
    assert p2["no_returns"] is False


def test_seller_cannot_create(seller):
    assert seller.post("/api/promotions", json=body()).status_code == 403
    assert seller.get("/api/promotions").status_code == 403
    assert seller.get("/api/promotions?current=1").status_code == 200


def test_validation(admin, product):
    for bad, field in [(body(percent=0), "percent"), (body(percent=91), "percent"),
                       (body(ends_on=(TODAY - timedelta(days=1)).isoformat()), "ends_on"),
                       (body(scope="category"), "category_id"), (body(scope="product"), "product_id"),
                       (body(kind="3x2"), "kind"), (body(name=""), "name"), (body(weekdays=0), "weekdays"),
                       (body(starts_on="ayer"), "starts_on")]:
        r = admin.post("/api/promotions", json=bad)
        assert r.status_code == 400, bad
        assert r.get_json()["field"] == field
    assert admin.post("/api/promotions", json=body(scope="product", product_id=product["id"])).status_code == 201


def test_patch_toggles_and_edits(admin):
    pid = admin.post("/api/promotions", json=body()).get_json()["promotion"]["id"]
    r = admin.patch(f"/api/promotions/{pid}", json={"active": False, "percent": 20})
    assert r.status_code == 200 and r.get_json()["promotion"]["active"] is False
    assert r.get_json()["promotion"]["percent"] == 20
    assert admin.patch(f"/api/promotions/{pid}", json={"percent": 95}).status_code == 400
    assert admin.patch("/api/promotions/999", json={"active": True}).status_code == 404


def test_snapshot_includes_current_promos(admin, seller):
    admin.post("/api/promotions", json=body(name="Hoy"))
    admin.post("/api/promotions", json=body(name="Lejana", starts_on=(TODAY + timedelta(days=90)).isoformat(),
                                            ends_on=(TODAY + timedelta(days=95)).isoformat()))
    admin.post("/api/promotions", json=body(name="Vieja", starts_on=(TODAY - timedelta(days=20)).isoformat(),
                                            ends_on=(TODAY - timedelta(days=10)).isoformat()))
    names = [p["name"] for p in seller.get("/api/catalog/snapshot").get_json()["promotions"]]
    assert names == ["Hoy"]
    assert [p["name"] for p in seller.get("/api/promotions?current=1").get_json()["promotions"]] == ["Hoy"]
