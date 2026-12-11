"""Clientes: datos de contacto, puntos de lealtad y saldo a favor."""
from __future__ import annotations

import calendar
import re
import uuid
from datetime import datetime, timedelta

from sqlalchemy import func, or_

from ..api_util import ConflictError, ValidationError, strict_int
from ..db import begin_write, session
from ..models import Client, Layaway, Return, Sale

ID_RE = re.compile(r"^[A-Za-z0-9-]{8,36}$")


class NotFound(Exception):
    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


def _phone(value) -> str:
    digits = re.sub(r"\D", "", str(value or ""))
    if digits and len(digits) != 10:
        raise ValidationError("El teléfono debe tener 10 dígitos.", "phone")
    return digits


def _check_phone_free(phone: str, client_id: str | None = None) -> None:
    if not phone:
        return
    q = session.query(Client).filter(Client.phone == phone, Client.active.is_(True))
    if client_id:
        q = q.filter(Client.id != client_id)
    other = q.first()
    if other:
        raise ConflictError(f"Ya existe un cliente con ese teléfono: {other.name}.", client_id=other.id)


def _name(value) -> str:
    name = str(value or "").strip()
    if not name:
        raise ValidationError("Escribe el nombre del cliente.", "name")
    return name[:120]


def create(data: dict) -> tuple[Client, bool]:
    """Devuelve (cliente, creado). Si el id del dispositivo ya existe, devuelve ese cliente."""
    cid = str(data.get("id") or uuid.uuid4())
    if not ID_RE.match(cid):
        raise ValidationError("Identificador de cliente no válido.", "id")
    existing = session.get(Client, cid)
    if existing:
        return existing, False
    name, phone = _name(data.get("name")), _phone(data.get("phone"))
    email = str(data.get("email") or "").strip()[:120]
    begin_write()
    from ..offline import event_time, is_offline
    notes = str(data.get("notes") or "").strip()[:1000]
    try:
        _check_phone_free(phone)
    except ConflictError:
        if not is_offline():
            raise
        # Registrado sin señal con un teléfono que ya tiene otro cliente: se guarda igual para no perder la venta
        # que depende de él, sin teléfono y con una nota para que el administrador revise si es la misma persona.
        other = session.query(Client).filter(Client.phone == phone, Client.active.is_(True)).first()
        notes = (f"Teléfono {phone} repetido: ya lo tiene {other.name if other else 'otro cliente'}. "
                 f"Revisa si es la misma persona. {notes}").strip()[:1000]
        phone = ""
    c = Client(id=cid, name=name, phone=phone, email=email, notes=notes, created_at=event_time(),
               marketing_ok=data.get("marketing_ok") is not False)
    try:
        _birthday(c, data)
    except ValidationError:
        session.rollback()
        raise
    session.add(c)
    session.commit()
    return c, True


def update(client_id: str, data: dict) -> Client:
    c = get(client_id)
    begin_write()
    c = session.get(Client, client_id)
    if "name" in data:
        c.name = _name(data["name"])
    if "phone" in data:
        phone = _phone(data["phone"])
        _check_phone_free(phone, c.id)
        c.phone = phone
    if "email" in data:
        c.email = str(data["email"] or "").strip()[:120]
    if "notes" in data:
        c.notes = str(data["notes"] or "").strip()[:1000]
    if "active" in data:
        c.active = bool(data["active"])
    try:
        _birthday(c, data)
    except ValidationError:
        session.rollback()
        raise
    if "marketing_ok" in data:
        c.marketing_ok = bool(data["marketing_ok"])
    session.commit()
    return c


def _birthday(c: Client, data: dict) -> None:
    """Día y mes (año opcional). El 29 de febrero se acepta; en años no bisiestos se felicita el 28."""
    if not any(k in data for k in ("birth_day", "birth_month", "birth_year")):
        return
    day = data.get("birth_day", c.birth_day)
    month = data.get("birth_month", c.birth_month)
    year = data.get("birth_year", c.birth_year)
    if day in (None, "") or month in (None, ""):
        c.birth_day = c.birth_month = c.birth_year = None
        return
    day, month = strict_int(day, "birth_day", 1, 31), strict_int(month, "birth_month", 1, 12)
    year = None if year in (None, "") else strict_int(year, "birth_year", 1900, datetime.now().year)
    if day > calendar.monthrange(year or 2000, month)[1]:  # 2000 es bisiesto: acepta 29 de febrero sin año
        raise ValidationError("Ese día no existe en ese mes.", "birth_day")
    c.birth_day, c.birth_month, c.birth_year = day, month, year


def get(client_id: str) -> Client:
    c = session.get(Client, client_id)
    if not c:
        raise NotFound("El cliente no existe.")
    return c


def search(q: str, limit: int = 20) -> list[Client]:
    query = session.query(Client).filter(Client.active.is_(True))
    q = (q or "").strip()
    if q:
        digits = re.sub(r"\D", "", q)
        conds = [Client.name.ilike(f"%{q}%")]
        if digits:
            conds.append(Client.phone.like(f"%{digits}%"))
        query = query.filter(or_(*conds))
    return query.order_by(Client.name).limit(limit).all()


def spent_12m(client_id: str) -> int:
    """Compras de los últimos 12 meses, netas de devoluciones."""
    since = datetime.now() - timedelta(days=365)
    paid = session.query(func.coalesce(func.sum(Sale.total_cents), 0)).filter(
        Sale.client_id == client_id, Sale.status == "paid", Sale.created_at >= since).scalar()
    back = (session.query(func.coalesce(func.sum(Return.refund_cents), 0)).join(Sale, Sale.id == Return.sale_id)
            .filter(Sale.client_id == client_id, Return.created_at >= since).scalar())
    return max(0, int(paid) - int(back))


def level_for(spent_cents: int) -> str:
    from ..blueprints.settings import loyalty_settings
    cfg = loyalty_settings()
    if spent_cents >= cfg["level_gold_cents"]:
        return "Oro"
    return "Plata" if spent_cents >= cfg["level_silver_cents"] else "Bronce"


def client_level(client_id: str) -> str:
    return level_for(spent_12m(client_id))


def client_dict(c: Client) -> dict:
    spent = spent_12m(c.id)
    return {"id": c.id, "name": c.name, "phone": c.phone, "email": c.email, "points": c.points,
            "credit_cents": c.credit_cents, "notes": c.notes, "active": c.active,
            "created_at": c.created_at.isoformat(), "level": level_for(spent), "spent_12m_cents": spent,
            "birth_day": c.birth_day, "birth_month": c.birth_month, "birth_year": c.birth_year,
            "marketing_ok": c.marketing_ok is not False}


def detail(client_id: str) -> dict:
    c = get(client_id)
    sales = (session.query(Sale).filter(Sale.client_id == c.id).order_by(Sale.created_at.desc()).limit(50).all())
    spent = session.query(func.coalesce(func.sum(Sale.total_cents), 0)).filter(
        Sale.client_id == c.id, Sale.status == "paid").scalar()
    layaways = session.query(Layaway).filter(Layaway.client_id == c.id).order_by(Layaway.created_at.desc()).all()
    return {
        "client": client_dict(c),
        "total_spent_cents": int(spent),
        "sales": [{"id": s.id, "folio": s.folio, "total_cents": s.total_cents, "status": s.status,
                   "created_at": s.created_at.isoformat()} for s in sales],
        "layaways": [{"id": l.id, "folio": l.folio, "total_cents": l.total_cents, "paid_cents": l.paid_cents,
                      "status": l.status, "deadline": l.deadline.isoformat()} for l in layaways],
    }


def _celebration(c: Client, year: int):
    """Fecha en que se felicita ese año: el 29 de febrero, en años no bisiestos, el 28."""
    from datetime import date
    day = c.birth_day
    if c.birth_month == 2 and day == 29 and not calendar.isleap(year):
        day = 28
    return date(year, c.birth_month, day)


WEEK_DAYS = 6


def birthdays(today) -> dict:
    """Clientes que cumplen hoy y en los próximos 6 días (solo quienes aceptan mensajes)."""
    rows = (session.query(Client).filter(Client.active.is_(True), Client.marketing_ok.is_not(False),
                                         Client.birth_day.is_not(None), Client.birth_month.is_not(None))
            .order_by(Client.name).all())

    def item(c: Client) -> dict:
        return {"id": c.id, "name": c.name, "phone": c.phone, "points": c.points,
                "greeted": c.last_birthday_greet == today.year, "birth_day": c.birth_day, "birth_month": c.birth_month}

    hoy, week = [], []
    for c in rows:
        if _celebration(c, today.year) == today:
            hoy.append(item(c))
            continue
        for k in range(1, WEEK_DAYS + 1):
            d = today + timedelta(days=k)
            if _celebration(c, d.year) == d:
                week.append((k, item(c)))
                break
    return {"today": hoy, "week": [x for _, x in sorted(week, key=lambda t: t[0])]}


def mark_greeted(client_id: str, year: int) -> Client:
    get(client_id)
    begin_write()
    c = session.get(Client, client_id)
    c.last_birthday_greet = year
    session.commit()
    return c
