from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import make_sub


def test_auth_flow(app):
    with TestClient(app) as c:
        assert c.get("/api/subscriptions").status_code == 401
        assert c.post("/api/auth/register", json={"email": "a@b.co", "password": "short"}).status_code == 422
        r = c.post("/api/auth/register", json={"email": "A@B.co", "password": "long enough password"})
        assert r.status_code == 201 and r.json()["email"] == "a@b.co"
        assert c.get("/api/auth/me").json()["email"] == "a@b.co"
        assert c.post("/api/auth/logout").status_code == 200
        assert c.get("/api/auth/me").status_code == 401
        bad = c.post("/api/auth/login", json={"email": "a@b.co", "password": "nope"})
        assert bad.status_code == 401
        ok = c.post("/api/auth/login", json={"email": "a@b.co", "password": "long enough password"})
        assert ok.status_code == 200


def test_writes_must_be_json(client):
    r = client.post("/api/subscriptions", content="name=x", headers={"content-type": "application/x-www-form-urlencoded"})
    assert r.status_code == 415


def test_users_cannot_see_each_others_subscriptions(app, client):
    sub = make_sub(client)["subscription"]
    with TestClient(app) as other:
        other.post("/api/auth/register", json={"email": "other@example.com", "password": "another long password"})
        assert other.get(f"/api/subscriptions/{sub['id']}").status_code == 404
        assert other.get("/api/subscriptions").json()["subscriptions"] == []


def test_create_derives_next_renewal_and_timeline(client):
    detail = make_sub(client)
    sub = detail["subscription"]
    assert sub["next_renewal"] == "2026-10-12" and sub["days_until"] == 22
    assert sub["cycle_label"] == "monthly" and sub["monthly_display"] == 15.99
    assert [e["kind"] for e in detail["timeline"]] == ["subscribed"]


def test_price_edit_is_logged(client):
    sub = make_sub(client)["subscription"]
    r = client.patch(f"/api/subscriptions/{sub['id']}", json={"price": 17.99, "price_effective_on": "2026-08-01"})
    assert r.status_code == 200
    body = r.json()
    assert body["subscription"]["price"] == 17.99
    assert body["price_history"]["changes"][0]["delta"] == 2.0
    assert "price_change" in [e["kind"] for e in body["timeline"]]
    # editing something else logs nothing
    r = client.patch(f"/api/subscriptions/{sub['id']}", json={"category": "TV"})
    assert len(r.json()["price_history"]["changes"]) == 1


def test_currency_is_fixed_after_creation(client):
    sub = make_sub(client)["subscription"]
    assert client.patch(f"/api/subscriptions/{sub['id']}", json={"currency": "EUR"}).status_code == 422


def test_usage_and_notes_feed_the_timeline(client):
    sub = make_sub(client)["subscription"]
    client.post(f"/api/subscriptions/{sub['id']}/usage", json={"on": "2026-09-10"})
    r = client.post(f"/api/subscriptions/{sub['id']}/usage", json={"on": "2026-09-01"})
    assert r.json()["subscription"]["last_used_at"] == "2026-09-10"  # never moves backwards
    r = client.post(f"/api/subscriptions/{sub['id']}/notes", json={"text": "Two episodes left."})
    kinds = [e["kind"] for e in r.json()["timeline"]]
    assert kinds.count("usage") == 2 and "note" in kinds
    assert client.post(f"/api/subscriptions/{sub['id']}/usage", json={"on": "2026-12-01"}).status_code == 422


def test_checkpoint_flow(client):
    sub = make_sub(client, started="2026-01-25")["subscription"]  # renews 2026-09-25
    cps = client.get("/api/checkpoints").json()["checkpoints"]
    assert [c["subscription"]["id"] for c in cps] == [sub["id"]]
    brief = cps[0]["brief"]
    assert brief["due_on"] == "2026-09-25" and brief["reason"] == "Stranger Things" and brief["never_used"]

    r = client.post(
        f"/api/subscriptions/{sub['id']}/decision",
        json={"decision": "keep", "reason": "Finale not out yet", "renewal_for": "2026-09-25"},
    )
    assert r.status_code == 201
    assert client.get("/api/checkpoints").json()["checkpoints"] == []
    kinds = [e["kind"] for e in r.json()["timeline"]]
    assert "decision" in kinds


def test_review_later_needs_a_future_date(client):
    sub = make_sub(client, started="2026-01-25")["subscription"]
    url = f"/api/subscriptions/{sub['id']}/decision"
    assert client.post(url, json={"decision": "review_later", "review_on": "2026-09-20"}).status_code == 422
    ok = client.post(url, json={"decision": "review_later", "review_on": "2026-09-23", "renewal_for": "2026-09-25"})
    assert ok.status_code == 201
    assert client.get("/api/checkpoints").json()["checkpoints"] == []


def test_pause_and_resume(client):
    sub = make_sub(client)["subscription"]
    r = client.post(f"/api/subscriptions/{sub['id']}/decision", json={"decision": "pause"})
    assert r.json()["subscription"]["effective_status"] == "paused"
    assert r.json()["subscription"]["next_renewal"] is None
    assert client.get("/api/overview").json()["totals"]["monthly"] == 0
    r = client.post(f"/api/subscriptions/{sub['id']}/resume")
    assert r.json()["subscription"]["effective_status"] == "active"


def test_cancellation_is_gated_by_the_checklist(client):
    sub = make_sub(client)["subscription"]
    sim = client.get(f"/api/subscriptions/{sub['id']}/simulation").json()["simulation"]
    assert sim["requires_checklist"] and len(sim["checklist"]) == 2
    assert sim["saved"]["annual"] == round(15.99 * 12, 2)

    blocked = client.post(f"/api/subscriptions/{sub['id']}/cancel", json={"acknowledged": []})
    assert blocked.status_code == 409 and len(blocked.json()["detail"]["missing"]) == 2

    ids = [i["id"] for i in sim["checklist"]]
    done = client.post(f"/api/subscriptions/{sub['id']}/cancel", json={"acknowledged": ids, "reason": "Finished it"})
    assert done.status_code == 201
    s = done.json()["subscription"]
    assert s["effective_status"] == "cancelled" and s["cancelled_on"] == "2026-09-20" and s["next_renewal"] is None
    assert client.post(f"/api/subscriptions/{sub['id']}/cancel", json={"acknowledged": ids}).status_code == 409


def test_cancelling_without_dependents_needs_no_checklist(client):
    sub = make_sub(client, dependents=[], important_content=[])["subscription"]
    assert client.get(f"/api/subscriptions/{sub['id']}/simulation").json()["simulation"]["requires_checklist"] is False
    assert client.post(f"/api/subscriptions/{sub['id']}/cancel", json={}).status_code == 201


def test_review_list_and_keep_snoozes(client):
    sub = make_sub(client, intended_until="2026-08-01", started="2026-01-01")["subscription"]
    items = client.get("/api/review").json()["items"]
    assert [i["subscription"]["id"] for i in items] == [sub["id"]]
    client.post(f"/api/subscriptions/{sub['id']}/decision", json={"decision": "keep", "reason": "Still using it"})
    assert client.get("/api/review").json()["items"] == []


def test_overview_totals_and_multi_currency(client):
    make_sub(client, name="A", price=10, category="Tools")
    make_sub(client, name="B", price=120, interval_unit="year", category="Tools")
    make_sub(client, name="C", price=280, currency="PKR", category="Media")
    client.patch("/api/settings", json={"display_currency": "USD"})
    o = client.get("/api/overview").json()
    assert o["totals"]["active"] == 3
    assert o["totals"]["monthly"] == 21.0 or abs(o["totals"]["monthly"] - 21.0) < 0.01  # 10 + 10 + 1 (280 PKR at 280/USD)
    assert o["categories"][0]["name"] == "Tools"


def test_trials_are_separate_from_spend(client):
    make_sub(client, name="Trialware", price=9.99, started="2026-09-15", trial_ends="2026-09-22")
    o = client.get("/api/overview").json()
    assert o["totals"]["monthly"] == 0 and o["totals"]["trials"] == 1 and o["totals"]["trials_monthly"] == 9.99
    assert o["checkpoints"][0]["brief"]["kind"] == "trial_end"


def test_calendar_month(client):
    make_sub(client, name="Weekly thing", price=5, interval_unit="week", started="2026-09-01")
    cal = client.get("/api/calendar", params={"year": 2026, "month": 9}).json()
    assert [e["on"] for e in cal["entries"]] == ["2026-09-01", "2026-09-08", "2026-09-15", "2026-09-22", "2026-09-29"]
    assert cal["entries"][0]["past"] is True and cal["entries"][-1]["past"] is False
    assert cal["total"] == 25.0


def test_dependency_map_merges_shared_dependents(client):
    make_sub(client, name="A", dependents=[{"kind": "person", "label": "Sister"}])
    make_sub(client, name="B", dependents=[{"kind": "person", "label": "sister"}, {"kind": "files", "label": "Photos"}])
    m = client.get("/api/dependency-map").json()
    deps = [n for n in m["nodes"] if n["type"] == "dependent"]
    assert len(deps) == 2 and len(m["edges"]) == 3
    assert next(n for n in deps if n["kind"] == "person")["subscription_ids"] == [1, 2]


def test_settings_round_trip(client):
    r = client.patch("/api/settings", json={"display_currency": "EUR", "rates": {"EUR": 0.9}, "stale_days": 60})
    assert r.status_code == 200 and r.json()["rates"]["EUR"] == 0.9 and r.json()["stale_days"] == 60
    assert client.patch("/api/settings", json={"display_currency": "XXX"}).status_code == 422


def test_interactive_api_docs_are_off_unless_asked_for(client):
    # The Swagger page pulls scripts from a CDN, which this app otherwise never does.
    assert client.get("/api/docs").status_code == 404
    assert client.get("/api/openapi.json").status_code == 200


def test_validation_errors_read_as_plain_sentences(client):
    def detail(path, body):
        r = client.post(path, json=body)
        assert r.status_code == 422
        return r.json()["detail"]

    assert detail("/api/auth/register", {"email": "x@y.co", "password": "short"}) == "Password needs at least 10 characters."
    assert detail("/api/auth/register", {"password": "a-long-password-1"}) == "Email is required."
    assert detail("/api/auth/register", {"email": "nope", "password": "a-long-password-1"}).startswith("Email:")
