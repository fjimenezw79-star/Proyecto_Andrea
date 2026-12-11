"""Etapa 8: cumpleaños de hoy y de esta semana."""
from datetime import date, timedelta

from server.db import session
from server.models import Client


def add(app, cid, name, d: date | None, phone="4731112233", marketing=True, greeted=None):
    with app.app_context():
        session.add(Client(id=cid, name=name, phone=phone, birth_day=d.day if d else None, birth_month=d.month if d else None,
                           marketing_ok=marketing, last_birthday_greet=greeted, points=120))
        session.commit()


def test_birthday_today_and_week(app, seller):
    today = date.today()
    add(app, "cli-hoy-0001", "Ana Hoy", today)
    add(app, "cli-sem-0001", "Beto Semana", today + timedelta(days=3), phone="4731112234")
    add(app, "cli-lej-0001", "Caro Lejos", today + timedelta(days=20), phone="4731112235")
    add(app, "cli-sin-0001", "Dani Sin", None, phone="4731112236")
    d = seller.get("/api/clients/birthdays").get_json()
    assert [c["name"] for c in d["today"]] == ["Ana Hoy"]
    assert d["today"][0] == {"id": "cli-hoy-0001", "name": "Ana Hoy", "phone": "4731112233", "points": 120, "greeted": False,
                             "birth_day": today.day, "birth_month": today.month}
    assert [c["name"] for c in d["week"]] == ["Beto Semana"]


def test_birthday_feb29_non_leap(app):
    from server.services.clients import birthdays
    add(app, "cli-feb-0029", "Fer Bisiesto", date(2024, 2, 29))
    with app.app_context():
        assert [c["name"] for c in birthdays(date(2027, 2, 28))["today"]] == ["Fer Bisiesto"]  # 2027 no es bisiesto
        assert birthdays(date(2028, 2, 28))["today"] == []  # 2028 sí: se felicita el 29
        assert [c["name"] for c in birthdays(date(2028, 2, 29))["today"]] == ["Fer Bisiesto"]
        assert [c["name"] for c in birthdays(date(2027, 2, 25))["week"]] == ["Fer Bisiesto"]


def test_week_crosses_new_year(app):
    from server.services.clients import birthdays
    add(app, "cli-ano-0001", "Gil Año", date(2000, 1, 2))
    with app.app_context():
        assert [c["name"] for c in birthdays(date(2026, 12, 29))["week"]] == ["Gil Año"]


def test_excludes_marketing_opt_out(app, seller):
    add(app, "cli-no-00001", "Hugo No", date.today(), marketing=False)
    assert seller.get("/api/clients/birthdays").get_json()["today"] == []


def test_greeted_marks_year(app, seller):
    add(app, "cli-hoy-0002", "Iris Hoy", date.today(), greeted=date.today().year - 1)
    assert seller.get("/api/clients/birthdays").get_json()["today"][0]["greeted"] is False
    r = seller.post("/api/clients/cli-hoy-0002/greeted")
    assert r.status_code == 200
    assert seller.get("/api/clients/birthdays").get_json()["today"][0]["greeted"] is True
    with app.app_context():
        assert session.get(Client, "cli-hoy-0002").last_birthday_greet == date.today().year
    assert seller.post("/api/clients/no-existe-01/greeted").status_code == 404
