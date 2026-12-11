import json
from datetime import date
from pathlib import Path

import pytest

from server.services.promos import apply_promos

CASES = json.loads((Path(__file__).parent / "fixtures" / "promos_cases.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_apply_promos_shared_cases(case):
    assert apply_promos(case["lines"], case["promos"], date.fromisoformat(case["day"])) == case["expect"]
