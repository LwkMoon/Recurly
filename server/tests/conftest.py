from __future__ import annotations

from datetime import date

import pytest
from fastapi.testclient import TestClient

from recurly.config import Config
from recurly.deps import get_today
from recurly.main import create_app

TODAY = date(2026, 9, 20)


@pytest.fixture()
def app():
    app = create_app(Config(database_url="sqlite://", allow_signups=True))
    app.dependency_overrides[get_today] = lambda: TODAY
    return app


@pytest.fixture()
def client(app):
    with TestClient(app) as c:
        r = c.post("/api/auth/register", json={"email": "moon@example.com", "password": "correct horse battery"})
        assert r.status_code == 201, r.text
        yield c


def make_sub(client, **overrides):
    body = {
        "name": "Netflix",
        "price": 15.99,
        "currency": "USD",
        "interval_every": 1,
        "interval_unit": "month",
        "started": "2026-01-12",
        "category": "Streaming",
        "reason": "Stranger Things",
        "intended_outcome": "Until the final season is finished",
        "dependents": [{"kind": "person", "label": "sister"}],
        "important_content": ["Stranger Things"],
        **overrides,
    }
    r = client.post("/api/subscriptions", json=body)
    assert r.status_code == 201, r.text
    return r.json()
