"""/api/promotions: promociones automáticas (las administra el dueño; todos leen las vigentes)."""
from __future__ import annotations

from flask import Blueprint, request
from flask_login import current_user, login_required

from ..api_util import fail, ok
from ..security import admin_required
from ..services import promos

bp = Blueprint("promotions", __name__, url_prefix="/api/promotions")


@bp.errorhandler(promos.NotFound)
def _missing(e):
    return fail(e.message, 404)


@bp.get("")
@login_required
def list_():
    if request.args.get("current"):
        return ok(promotions=[promos.promo_dict(p) for p in promos.current()])
    if not current_user.is_admin:
        return fail("Solo el administrador puede ver todas las promociones.", 403)
    return ok(promotions=[promos.promo_dict(p) for p in promos.list_all()])


@bp.post("")
@admin_required
def create():
    return ok("Promoción creada.", 201, promotion=promos.promo_dict(promos.create(request.get_json(silent=True) or {})))


@bp.patch("/<int:promo_id>")
@admin_required
def update(promo_id: int):
    p = promos.update(promo_id, request.get_json(silent=True) or {})
    return ok("Promoción actualizada.", promotion=promos.promo_dict(p))
