"""Demo data. Dates are relative to today, so the demo always looks current.

    python -m recurly.seed            # creates demo@recurly.local / demo-password-1
    python -m recurly.seed --reset    # wipes that account first
"""
from __future__ import annotations

import argparse
from datetime import date, timedelta

from sqlalchemy import select

from .billing import add_months
from .config import load_config
from .db import make_engine, make_session_factory
from .models import Base, User
from .schemas import DependentIn, SubscriptionIn
from .security import hash_password
from .services import add_event, create_subscription

EMAIL = "demo@recurly.local"
PASSWORD = "demo-password-1"


def _iso(d: date) -> str:
    return d.isoformat()


def populate(db, user: User, today: date) -> None:
    def ago(days: int) -> date:
        return today - timedelta(days=days)

    def ahead(days: int) -> date:
        return today + timedelta(days=days)

    def started_for(next_due: date, every: int, unit: str, cycles_back: int) -> date:
        if unit == "month":
            return add_months(next_due, -every * cycles_back)
        if unit == "year":
            return add_months(next_due, -12 * every * cycles_back)
        step = every * (7 if unit == "week" else 1)
        return next_due - timedelta(days=step * cycles_back)

    def make(**kw):
        deps = [DependentIn(**d) for d in kw.pop("dependents", [])]
        sub = create_subscription(db, user, SubscriptionIn(dependents=deps, **kw), today)
        return sub

    def use(sub, *days_ago):
        for n in days_ago:
            add_event(sub, "usage", ago(n), {})
        sub.last_used_at = ago(min(days_ago))

    def note(sub, days_ago, text):
        add_event(sub, "note", ago(days_ago), {"text": text})

    def price_change(sub, days_ago, old, new):
        add_event(sub, "price_change", ago(days_ago), {"from": old, "to": new, "currency": sub.currency})

    def decide(sub, days_ago, decision, reason, renewal_for=None):
        data = {"decision": decision, "reason": reason}
        if renewal_for:
            data["renewal_for"] = _iso(renewal_for)
        add_event(sub, "decision", ago(days_ago), data)

    # Netflix: a checkpoint is open, the price has gone up once, someone else depends on it.
    due = ahead(4)
    s = make(name="Netflix", price=15.99, currency="USD", started=started_for(due, 1, "month", 8),
             category="Streaming", payment_method="Visa ending 4417",
             reason="Stranger Things. Watching the last season with my sister.",
             intended_outcome="Until the final season is finished", value_rating=4,
             manage_url="https://www.netflix.com/cancelplan",
             important_content=["Stranger Things watchlist"],
             dependents=[{"kind": "person", "label": "Sister", "note": "Watches on her own profile."}])
    price_change(s, 120, 13.99, 15.99)
    use(s, 9, 16, 30, 47)
    note(s, 26, "Two episodes left. Saving them for when she visits.")
    decide(s, 27, "keep", "Final season not finished.", add_months(due, -1))

    # iCloud+: quiet, essential, easy.
    due = ahead(17)
    s = make(name="iCloud+ 200 GB", price=2.99, currency="USD", started=started_for(due, 1, "month", 30),
             category="Cloud", payment_method="Visa ending 4417",
             reason="Phone backups and the family photo library.",
             intended_outcome="For as long as the photos live there", value_rating=5,
             important_content=["Family photo library"],
             dependents=[{"kind": "files", "label": "Family photos"}, {"kind": "storage", "label": "Phone backups"},
                         {"kind": "person", "label": "Mother", "note": "Shared album."}])
    use(s, 1, 6, 21)

    # Adobe: purpose finished months ago, barely used since, phone call to cancel.
    due = ahead(11)
    s = make(name="Adobe Creative Cloud", price=54.99, currency="USD", started=started_for(due, 1, "month", 14),
             category="Creative", payment_method="Mastercard ending 0932",
             reason="Client rebrand project. Needed Illustrator and InDesign.",
             intended_outcome="Until the rebrand ships", intended_until=ago(92), value_rating=2,
             cancellation_difficulty="phone_call", manage_url="https://account.adobe.com/plans",
             important_content=["Rebrand source files"],
             dependents=[{"kind": "project", "label": "Rebrand assets", "note": "Native .ai and .indd files."}])
    price_change(s, 270, 49.99, 52.99)
    price_change(s, 95, 52.99, 54.99)
    use(s, 71, 79, 96)
    note(s, 62, "Rebrand delivered. Keeping it until the final invoice clears.")

    # Notion: actively used and depended on.
    due = ahead(23)
    s = make(name="Notion Plus", price=10.00, currency="USD", started=started_for(due, 1, "month", 11),
             category="Work tools", reason="Shared wiki for the client project.",
             intended_outcome="For the length of the engagement", value_rating=4,
             dependents=[{"kind": "project", "label": "Client wiki"}, {"kind": "person", "label": "Freelance partner"}])
    use(s, 0, 2, 3, 5)

    # Copilot: a one-month trial of a tool that became a habit, then wasn't.
    due = ahead(14)
    s = make(name="GitHub Copilot", price=10.00, currency="USD", started=started_for(due, 1, "month", 6),
             category="Work tools", reason="Trying it for a month on the side project.",
             intended_outcome="A month of evaluation", intended_until=ago(150), value_rating=2)
    use(s, 62, 70, 88)

    # Spotify Duo.
    due = ahead(8)
    s = make(name="Spotify Duo", price=16.99, currency="USD", started=started_for(due, 1, "month", 19),
             category="Streaming", reason="Shared plan with a housemate.", value_rating=4,
             dependents=[{"kind": "person", "label": "Housemate"}])
    price_change(s, 200, 14.99, 16.99)
    use(s, 0, 1, 2)

    # Hosting: yearly, so its checkpoint opens three weeks out.
    due = ahead(19)
    s = make(name="Domain and hosting", price=18.88, currency="USD", interval_unit="year", started=started_for(due, 1, "year", 3),
             category="Hosting", reason="Portfolio and client landing pages.",
             intended_outcome="For as long as the sites are live", value_rating=5,
             dependents=[{"kind": "project", "label": "Portfolio site"}, {"kind": "project", "label": "Client landing pages"}])
    price_change(s, 340, 15.98, 18.88)
    use(s, 4, 12)

    # Climbing gym, in euro.
    due = ahead(6 + 20)
    s = make(name="Climbing gym", price=48.00, currency="EUR", started=started_for(due, 1, "month", 9),
             category="Health", reason="Get out of the chair. Aim for three sessions a week.",
             intended_outcome="A habit that outlives the subscription", value_rating=3,
             cancellation_difficulty="phone_call")
    use(s, 26, 33, 40)
    note(s, 18, "Two sessions a week lately. Not three.")

    # Custom interval: every six weeks.
    due = ahead(15)
    s = make(name="Coffee beans", price=18.00, currency="USD", interval_every=6, interval_unit="week",
             started=started_for(due, 6, "week", 7), category="Food", reason="Fresh beans without the shop run.",
             value_rating=4, cancellation_difficulty="annoying")
    use(s, 10, 52)

    # Trial ending in two days.
    s = make(name="Duolingo Super", price=12.99, currency="USD", started=ago(5), trial_ends=ahead(2),
             category="Learning", reason="Enough Portuguese to get around before the trip.",
             intended_outcome="Until the trip", intended_until=ahead(100))
    use(s, 0, 1, 2, 4)

    # Trial ending later.
    make(name="Figma Professional", price=15.00, currency="USD", started=ago(3), trial_ends=ahead(11),
         category="Creative", reason="Evaluating it for the team. Decide before the trial converts.")

    # Paused.
    due = ahead(20)
    s = make(name="Headspace", price=12.99, currency="USD", started=started_for(due, 1, "month", 12),
             category="Health", reason="Sleep, mostly.", value_rating=3)
    use(s, 55, 60)
    db.flush()
    s.status = "paused"
    add_event(s, "status", ago(21), {"from": "active", "to": "paused"})
    decide(s, 21, "pause", "Travelling. Revisit when back.")

    # Cancelled, with a full history.
    s = make(name="Dropbox Plus", price=11.99, currency="USD", started=ago(900), category="Cloud",
             reason="Moving files between machines.", intended_outcome="Until the move to iCloud is done",
             value_rating=2)
    price_change(s, 500, 9.99, 11.99)
    use(s, 140, 200)
    db.flush()
    decide(s, 61, "cancel", "Everything lives in iCloud now.", ago(61))
    s.status = "cancelled"
    s.cancelled_on = ago(61)
    add_event(s, "status", ago(61), {"from": "active", "to": "cancelled"})
    db.flush()


def main() -> None:
    parser = argparse.ArgumentParser(description="Create demo data.")
    parser.add_argument("--reset", action="store_true", help="delete the demo account first")
    args = parser.parse_args()

    engine = make_engine(load_config().database_url)
    Base.metadata.create_all(engine)
    session = make_session_factory(engine)()
    existing = session.scalar(select(User).where(User.email == EMAIL))
    if existing and not args.reset:
        print(f"{EMAIL} already exists. Use --reset to rebuild it.")
        return
    if existing:
        session.delete(existing)
        session.commit()
    user = User(email=EMAIL, password_hash=hash_password(PASSWORD))
    session.add(user)
    session.commit()
    populate(session, user, date.today())
    session.commit()
    print(f"Demo account ready.\n  email:    {EMAIL}\n  password: {PASSWORD}")


if __name__ == "__main__":
    main()
