"""Temporadas del sistema y de la tienda (gemela de web/src/lib/season.ts)."""
from __future__ import annotations

import re
from datetime import date

SEASONS = ("clases", "muertos", "navidad")
MODES = ("auto", "off", *SEASONS)
DEFAULT_SEASON_DATES = {"clases": ["08-01", "08-31"], "muertos": ["10-28", "11-02"], "navidad": ["12-01", "12-31"]}
_MMDD = re.compile(r"^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")


def valid_dates(v) -> bool:
    if not isinstance(v, dict) or set(v) != set(SEASONS):
        return False
    for r in v.values():
        if not (isinstance(r, list) and len(r) == 2 and all(isinstance(x, str) and _MMDD.match(x) for x in r)):
            return False
        for x in r:
            m, d = map(int, x.split("-"))
            try:
                date(2024, m, d)  # año bisiesto: 02-29 es válido
            except ValueError:
                return False
    return True


def _inside(md: str, a: str, b: str) -> bool:
    return a <= md <= b if a <= b else (md >= a or md <= b)  # rango que cruza el año nuevo


def season_for(day: date, settings: dict) -> str:
    mode = settings.get("season_mode", "auto")
    if mode in SEASONS:
        return mode
    if mode != "auto":
        return ""
    dates = settings.get("season_dates")
    dates = dates if valid_dates(dates) else DEFAULT_SEASON_DATES
    md = day.strftime("%m-%d")
    return next((s for s in SEASONS if _inside(md, *dates[s])), "")
