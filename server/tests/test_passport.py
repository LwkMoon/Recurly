from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient

from recurly import passport
from tests.conftest import make_sub

SCHEMA_FILE = Path(__file__).resolve().parents[2] / "schema" / "passport.v1.schema.json"


def _rich(client):
    sub = make_sub(client, intended_until="2026-12-01", value_rating=4, cancellation_difficulty="annoying")["subscription"]
    sid = sub["id"]
    client.patch(f"/api/subscriptions/{sid}", json={"price": 17.99, "price_effective_on": "2026-06-01"})
    client.post(f"/api/subscriptions/{sid}/usage", json={"on": "2026-09-01"})
    client.post(f"/api/subscriptions/{sid}/notes", json={"text": "Season four is out."})
    client.post(
        f"/api/subscriptions/{sid}/decision",
        json={"decision": "keep", "reason": "Final season not finished", "renewal_for": "2026-10-12"},
    )
    return sid


def test_export_shape_matches_the_documented_example(client):
    sid = _rich(client)
    p = client.get(f"/api/passport/{sid}").json()
    assert p["name"] == "Netflix" and p["price"] == 17.99 and p["billing_cycle"] == "monthly"
    assert p["purpose"] == "Stranger Things"
    assert p["dependencies"] == [{"kind": "person", "label": "sister"}]
    assert p["decision_history"] == [
        {"date": "2026-09-20", "decision": "keep", "reason": "Final season not finished", "renewal_for": "2026-10-12"}
    ]
    assert p["price_history"] == [{"date": "2026-06-01", "from": 15.99, "to": 17.99}]


def test_round_trip_into_a_fresh_install(app, client):
    sid = _rich(client)
    original = client.get(f"/api/passport/{sid}").json()
    with TestClient(app) as fresh:
        fresh.post("/api/auth/register", json={"email": "new@example.com", "password": "a different long password"})
        r = fresh.post("/api/passport/import", json={"passports": [original]})
        assert r.status_code == 200 and len(r.json()["imported"]) == 1
        new_id = r.json()["imported"][0]["id"]
        again = fresh.get(f"/api/passport/{new_id}").json()
        assert again == original
        detail = fresh.get(f"/api/subscriptions/{new_id}").json()
        assert detail["subscription"]["price"] == 17.99
        assert detail["subscription"]["last_used_at"] == "2026-09-01"


def test_import_modes(client):
    sid = _rich(client)
    p = client.get(f"/api/passport/{sid}").json()
    skip = client.post("/api/passport/import", json={"passports": [p], "mode": "skip"}).json()
    assert skip["skipped"][0]["reason"] == "already exists" and not skip["imported"]
    copy = client.post("/api/passport/import", json={"passports": [p], "mode": "copy"}).json()
    assert len(copy["imported"]) == 1
    replace = client.post("/api/passport/import", json={"passports": [p], "mode": "replace"}).json()
    assert len(replace["replaced"]) == 1
    assert len(client.get("/api/subscriptions").json()["subscriptions"]) == 2


def test_import_reports_bad_items_without_failing_the_rest(client):
    good = {"name": "Good", "price": 5, "started": "2026-01-01"}
    r = client.post("/api/passport/import", json={"passports": [{"name": "Bad", "price": -1, "started": "nope"}, good]}).json()
    assert len(r["imported"]) == 1 and r["errors"][0]["index"] == 0 and r["errors"][0]["name"] == "Bad"


def test_string_shorthand_and_custom_cycles_are_accepted(client):
    r = client.post(
        "/api/passport/import",
        json={"passports": [{"name": "X", "price": 5, "started": "2026-01-01", "dependencies": ["sister"], "billing_cycle": {"every": 6, "unit": "week"}}]},
    ).json()
    sub = client.get(f"/api/subscriptions/{r['imported'][0]['id']}").json()["subscription"]
    assert sub["dependents"][0]["label"] == "sister" and sub["cycle_label"] == "every 6 weeks"


def test_zip_export_has_one_file_per_subscription(client):
    make_sub(client, name="Netflix")
    make_sub(client, name="Netflix", started="2026-02-02")
    z = zipfile.ZipFile(io.BytesIO(client.get("/api/passport/export.zip").content))
    assert sorted(z.namelist()) == ["passports/netflix-2.passport.json", "passports/netflix.passport.json"]
    assert json.loads(z.read("passports/netflix.passport.json"))["name"] == "Netflix"


def test_committed_json_schema_is_current():
    assert SCHEMA_FILE.exists(), "run: python -m scripts.export_schema"
    assert json.loads(SCHEMA_FILE.read_text()) == json.loads(json.dumps(passport.json_schema()))
