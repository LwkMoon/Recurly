"""Writes that more than one entry point needs (API, passport import, seed)."""
from __future__ import annotations

from datetime import date

from sqlalchemy.orm import Session

from .models import Dependent, Event, Subscription, User
from .schemas import SubscriptionIn


def add_event(sub: Subscription, kind: str, on: date, data: dict | None = None) -> Event:
    event = Event(kind=kind, occurred_on=on, data=data or {})
    sub.events.append(event)
    return event


def status_for(trial_ends: date | None, today: date) -> str:
    return "trial" if trial_ends and trial_ends > today else "active"


def create_subscription(db: Session, user: User, body: SubscriptionIn, today: date) -> Subscription:
    sub = Subscription(
        user_id=user.id,
        name=body.name.strip(),
        price=round(body.price, 2),
        currency=body.currency,
        interval_every=body.interval_every,
        interval_unit=body.interval_unit,
        started=body.started,
        trial_ends=body.trial_ends,
        status=status_for(body.trial_ends, today),
        category=body.category.strip(),
        payment_method=body.payment_method.strip(),
        manage_url=body.manage_url,
        reason=body.reason.strip(),
        intended_outcome=body.intended_outcome.strip(),
        intended_until=body.intended_until,
        cancellation_difficulty=body.cancellation_difficulty,
        value_rating=body.value_rating,
        important_content=list(body.important_content),
    )
    sub.dependents = [
        Dependent(kind=d.kind, label=d.label.strip(), note=d.note.strip()) for d in body.dependents
    ]
    db.add(sub)
    db.flush()
    add_event(
        sub,
        "subscribed",
        body.started,
        {
            "price": sub.price,
            "currency": sub.currency,
            "every": sub.interval_every,
            "unit": sub.interval_unit,
        },
    )
    if sub.trial_ends:
        add_event(sub, "trial", body.started, {"ends_on": sub.trial_ends.isoformat()})
    db.flush()
    return sub
