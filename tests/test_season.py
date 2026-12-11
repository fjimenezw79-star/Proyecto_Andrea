"""Temporadas: misma regla que web/src/lib/season.ts, para la tienda en línea."""
from datetime import date

import pytest

from server.services.season import DEFAULT_SEASON_DATES, season_for


@pytest.mark.parametrize("day,want", [("2026-07-31", ""), ("2026-08-01", "clases"), ("2026-11-02", "muertos"),
                                      ("2026-11-03", ""), ("2026-12-31", "navidad")])
def test_borders(day, want):
    assert season_for(date.fromisoformat(day), {"season_mode": "auto", "season_dates": DEFAULT_SEASON_DATES}) == want


def test_off_and_fixed():
    assert season_for(date(2026, 8, 10), {"season_mode": "off", "season_dates": DEFAULT_SEASON_DATES}) == ""
    assert season_for(date(2026, 3, 10), {"season_mode": "navidad", "season_dates": DEFAULT_SEASON_DATES}) == "navidad"


def test_settings_validate_dates(admin):
    bad = admin.put("/api/settings", json={"season_dates": {**DEFAULT_SEASON_DATES, "clases": ["08-40", "08-31"]}})
    assert bad.status_code == 400
    assert admin.put("/api/settings", json={"season_mode": "rosa"}).status_code == 400
    assert admin.put("/api/settings", json={"season_mode": "clases"}).status_code == 200


def test_public_season_endpoint(client, admin):
    admin.put("/api/settings", json={"season_mode": "muertos", "season_decor": False})
    d = client.get("/api/season").get_json()
    assert (d["season"], d["decor"]) == ("muertos", False)


def test_store_page_has_data_season(admin, client):
    admin.put("/api/settings", json={"season_mode": "clases"})
    from server.store import render_page
    with client.application.test_request_context():
        assert 'data-season="clases"' in render_page("/", "/api/store", "https://x.test")
