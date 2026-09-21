from datetime import date

from sqlalchemy import select

from recurly.db import make_engine, make_session_factory
from recurly.models import Base, Subscription, User
from recurly.seed import populate
from recurly.serialize import Ctx, serialize_subscription


def test_demo_data_builds_and_shows_every_state():
    engine = make_engine("sqlite://")
    Base.metadata.create_all(engine)
    db = make_session_factory(engine)()
    user = User(email="x@y.z", password_hash="x")
    db.add(user)
    db.commit()
    today = date(2026, 9, 20)
    populate(db, user, today)
    db.commit()
    ctx = Ctx.for_user(user, today)
    rows = [serialize_subscription(s, ctx) for s in db.scalars(select(Subscription))]
    states = {r["effective_status"] for r in rows}
    assert states == {"active", "trial", "paused", "cancelled"}
    assert any(r["cycle_label"] == "every 6 weeks" for r in rows)
    assert any(r["currency"] == "EUR" for r in rows)
