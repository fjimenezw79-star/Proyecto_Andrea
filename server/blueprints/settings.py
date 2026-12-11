"""/api/settings: datos del negocio que se muestran en tienda, tickets y etiquetas."""
from __future__ import annotations

from flask import Blueprint, request
from flask_login import login_required

from ..api_util import fail, ok
from ..db import begin_write, session
from ..models import Setting
from ..security import admin_required
from ..services.season import DEFAULT_SEASON_DATES, MODES, season_for, valid_dates

bp = Blueprint("settings", __name__, url_prefix="/api/settings")

DEFAULT_SETTINGS = {
    "business_name": "Modas Andrea",
    "business_subtitle": "Yuda",
    "whatsapp": "",
    "address": "",
    "ticket_width_mm": 58,
    "label_size": "50x25",
    "low_stock_threshold": 2,
    "ticket_footer": "¡Gracias por tu compra!",
    "ai_monthly_limit": 100,
    "business_hours": "",
    "store_tagline": "Para la escuela,\nla casa y\nlas noches frías.",
    "store_intro": "Mochilas de tus personajes favoritos, termos, cobijas, relojes y útiles. Escoge aquí, pide por WhatsApp y recoge en la tienda.",
    "store_hide_sold_out": False,
    # Clientes frecuentes (etapa 8). points_per_pesos toma como valor inicial POINTS_PER_PESOS del .env.
    "points_per_pesos": 10,
    "point_value_cents": 10,
    "points_min_redeem": 100,
    "level_silver_cents": 300000,
    "level_gold_cents": 800000,
    "birthday_message": "¡Feliz cumpleaños, {nombre}! 🎂 En {negocio} te esperamos con un detalle. "
                        "Tienes {puntos} puntos para usar en tu próxima compra.",
    # Meta del día (una sola para toda la tienda)
    "goal_sales_cents": 600000,
    "goal_pieces": 25,
    "goal_clients": 12,
    # Temas de temporada: auto (por fecha) | off (siempre azul) | una temporada fija
    "season_mode": "auto",
    "season_decor": True,
    "season_dates": DEFAULT_SEASON_DATES,
    # Alta de producto con foto: muestra "Llenar con IA" (si hay clave de IA)
    "ai_product_fill": True,
}

LOYALTY_SUGGESTED = {"points_per_pesos": 10, "point_value_cents": 10, "points_min_redeem": 100}

RANGES = {"ticket_width_mm": (40, 112), "low_stock_threshold": (0, 1000), "ai_monthly_limit": (0, 10_000),
          "points_per_pesos": (1, 1000), "point_value_cents": (1, 10_000), "points_min_redeem": (0, 100_000),
          "level_silver_cents": (0, 10**10), "level_gold_cents": (0, 10**10),
          "goal_sales_cents": (0, 10**10), "goal_pieces": (0, 100_000), "goal_clients": (0, 100_000)}
CHOICES = {"label_size": ("50x25", "carta-30", "carta-20", "carta-10"), "season_mode": MODES}
MAX_LEN = {"ticket_footer": 200, "business_name": 80, "business_subtitle": 80, "whatsapp": 20, "address": 200,
           "business_hours": 120, "store_tagline": 120, "store_intro": 300, "birthday_message": 500}


def get_settings() -> dict:
    out = dict(DEFAULT_SETTINGS)
    try:
        from flask import current_app
        out["points_per_pesos"] = int(current_app.config.get("POINTS_PER_PESOS", 10))
    except RuntimeError:  # fuera de la app
        pass
    out.update({s.key: s.value for s in session.query(Setting).all() if s.key in DEFAULT_SETTINGS})
    for k, options in CHOICES.items():
        if out[k] not in options:  # valor de una versión anterior (por ejemplo "carta")
            out[k] = DEFAULT_SETTINGS[k]
    return out


@bp.get("")
@login_required
def read():
    return ok(settings=get_settings())


@bp.put("")
@admin_required
def update():
    data = request.get_json(silent=True) or {}
    unknown = [k for k in data if k not in DEFAULT_SETTINGS]
    if unknown:
        return fail(f"Configuración desconocida: {', '.join(unknown)}.", 400, unknown[0])
    begin_write()
    for k, v in data.items():
        want = type(DEFAULT_SETTINGS[k])
        if (want is not bool and isinstance(v, bool)) or not isinstance(v, want):
            return fail("Valor no válido.", 400, k)
        if k in RANGES and not RANGES[k][0] <= v <= RANGES[k][1]:
            return fail(f"El valor debe estar entre {RANGES[k][0]} y {RANGES[k][1]}.", 400, k)
        if k in CHOICES and v not in CHOICES[k]:
            return fail("Elige una de las opciones.", 400, k)
        if k == "season_dates" and not valid_dates(v):
            return fail("Fechas de temporada no válidas: usa MM-DD para inicio y fin.", 400, k)
        if k in MAX_LEN and len(v) > MAX_LEN[k]:
            return fail(f"Máximo {MAX_LEN[k]} caracteres.", 400, k)
        session.merge(Setting(key=k, value=v))
    merged = {**get_settings(), **data}
    if merged["level_gold_cents"] < merged["level_silver_cents"]:
        session.rollback()
        return fail("El nivel Oro debe pedir más compras que el nivel Plata.", 400, "level_gold_cents")
    session.commit()
    return ok("Configuración guardada.", settings=get_settings())


public_bp = Blueprint("season", __name__, url_prefix="/api")


@public_bp.get("/season")
def season():
    """Público (también en la pantalla de entrada): la temporada de hoy y si van adornos."""
    from datetime import date
    s = get_settings()
    return ok(season=season_for(date.today(), s), decor=bool(s["season_decor"]), mode=s["season_mode"],
              dates=s["season_dates"])


def loyalty_settings() -> dict:
    s = get_settings()
    return {k: s[k] for k in ("points_per_pesos", "point_value_cents", "points_min_redeem", "level_silver_cents",
                              "level_gold_cents")}
