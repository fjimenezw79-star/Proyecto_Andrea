"""Convierte las capturas PNG de docs/img (de `npm run capturas`) a WebP y borra los PNG.

    .venv/bin/python -m scripts.capturas_webp
"""
from pathlib import Path

from PIL import Image

IMG = Path(__file__).resolve().parents[1] / "docs" / "img"

if __name__ == "__main__":  # pragma: no cover
    for png in sorted(IMG.glob("*.png")):
        Image.open(png).convert("RGB").save(png.with_suffix(".webp"), quality=82, method=6)
        png.unlink()
        print("listo", png.with_suffix(".webp").name)
