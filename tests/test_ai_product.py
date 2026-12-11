"""Etapa 8: alta de producto con foto, "Llenar con IA". Nunca llama a la API real."""
from server.db import session
from server.models import AiQuery
from tests.test_ai import FakeClient, data_url, enabled, products  # noqa: F401  (fixtures)

GOOD = {"name": "Mochila de Stitch con orejas", "category_id": None, "description": "Mochila escolar azul.",
        "price_cents": 45000, "attrs": {"Color": "Azul"}}


def test_ai_product_requires_key(admin):
    assert admin.post("/api/vision/ai/product", json={"image": data_url(), "similar": []}).status_code == 503


def test_ai_product_counts_quota(admin, enabled, cat_id):  # noqa: F811
    fake = enabled(FakeClient({**GOOD, "category_id": cat_id}))
    r = admin.post("/api/vision/ai/product", json={"image": data_url(), "similar": []})
    assert r.status_code == 200, r.get_json()
    d = r.get_json()
    assert (d["name"], d["category_id"], d["price_cents"], d["used"]) == (GOOD["name"], cat_id, 45000, 1)
    assert session.query(AiQuery).one().status == "ok"
    assert fake.calls[0]["output_config"]["format"]["type"] == "json_schema"


def test_ai_product_error_does_not_count(admin, enabled):  # noqa: F811
    from server import ai
    enabled(FakeClient(error=ai.AiUnavailable("caída")))
    assert admin.post("/api/vision/ai/product", json={"image": data_url(), "similar": []}).status_code == 502
    assert admin.get("/api/vision/ai").get_json()["used"] == 0


def test_ai_product_sanitizes(admin, enabled):  # noqa: F811
    enabled(FakeClient({"name": "x" * 300, "category_id": 9999, "description": "d" * 900, "price_cents": 0,
                        "attrs": {"a" * 60: "b" * 60, "Talla": "M", "Color": "Rojo", "Extra": "sí"}}))
    d = admin.post("/api/vision/ai/product", json={"image": data_url(), "similar": []}).get_json()
    assert len(d["name"]) == 120 and len(d["description"]) == 400
    assert d["category_id"] is None and d["price_cents"] is None
    assert len(d["attrs"]) <= 3 and all(len(k) <= 40 and len(v) <= 40 for k, v in d["attrs"].items())


def test_ai_product_sends_similar_products(admin, enabled, products):  # noqa: F811
    fake = enabled(FakeClient(GOOD))
    assert admin.post("/api/vision/ai/product", json={"image": data_url(), "similar": products[:2]}).status_code == 200
    text = " ".join(b.get("text", "") for b in fake.calls[0]["messages"][0]["content"])
    assert "Termo rosa" in text and "Termo azul" in text and "$200" in text


def test_ai_product_respects_setting_off(admin, enabled):  # noqa: F811
    enabled(FakeClient(GOOD))
    assert admin.put("/api/settings", json={"ai_product_fill": False}).status_code == 200
    assert admin.post("/api/vision/ai/product", json={"image": data_url(), "similar": []}).status_code == 403
    assert admin.get("/api/vision/ai").get_json()["product_fill"] is False


def test_ai_product_is_admin_only(seller, enabled):  # noqa: F811
    enabled(FakeClient(GOOD))
    assert seller.post("/api/vision/ai/product", json={"image": data_url(), "similar": []}).status_code == 403
