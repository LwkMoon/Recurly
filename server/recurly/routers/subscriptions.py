from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import engine
from ..db import get_db
from ..deps import current_user, get_today, owned_subscription
from ..models import Dependent, Subscription, User
from ..schemas import (
    CancelIn,
    DecisionIn,
    NoteIn,
    OutcomeIn,
    SubscriptionIn,
    SubscriptionPatch,
    UsageIn,
)
from ..serialize import (
    Ctx,
    build_facts,
    serialize_price_history,
    serialize_subscription,
    serialize_timeline,
)
from ..services import add_event, create_subscription, status_for

router = APIRouter(prefix="/api/subscriptions", tags=["subscriptions"])

_NOT_NULL = {
    "name", "price", "currency", "interval_every", "interval_unit", "started",
    "category", "payment_method", "manage_url", "reason", "intended_outcome",
    "cancellation_difficulty", "important_content", "dependents",
}


def _detail(sub: Subscription, ctx: Ctx) -> dict:
    return {
        "subscription": serialize_subscription(sub, ctx),
        "timeline": serialize_timeline(sub),
        "price_history": serialize_price_history(sub),
    }


def _iso_data(**kwargs) -> dict:
    out = {}
    for key, value in kwargs.items():
        if value is None or value == "":
            continue
        out[key] = value.isoformat() if isinstance(value, date) else value
    return out


@router.get("")
def list_subscriptions(
    user: User = Depends(current_user), db: Session = Depends(get_db), today: date = Depends(get_today)
) -> dict:
    ctx = Ctx.for_user(user, today)
    subs = db.scalars(
        select(Subscription).where(Subscription.user_id == user.id).order_by(Subscription.name)
    ).all()
    return {"today": today, "display_currency": ctx.display, "subscriptions": [serialize_subscription(s, ctx) for s in subs]}


@router.post("", status_code=201)
def create(
    body: SubscriptionIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
) -> dict:
    if body.trial_ends and body.trial_ends < body.started:
        raise HTTPException(422, "The trial cannot end before the subscription starts.")
    sub = create_subscription(db, user, body, today)
    db.commit()
    return _detail(sub, Ctx.for_user(user, today))


@router.get("/{sub_id}")
def get_one(
    sub_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
) -> dict:
    return _detail(owned_subscription(db, user, sub_id), Ctx.for_user(user, today))


@router.patch("/{sub_id}")
def update(
    sub_id: int,
    body: SubscriptionPatch,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
) -> dict:
    sub = owned_subscription(db, user, sub_id)
    data = body.model_dump(exclude_unset=True)
    for key in _NOT_NULL & data.keys():
        if data[key] is None:
            raise HTTPException(422, f"{key.replace('_', ' ')} cannot be empty.")

    effective_on = data.pop("price_effective_on", None)
    dependents = data.pop("dependents", None)

    if "currency" in data and data["currency"] != sub.currency:
        raise HTTPException(422, "Currency cannot change once a subscription exists. Add a new subscription instead.")
    data.pop("currency", None)

    started = data.get("started", sub.started)
    trial_ends = data.get("trial_ends", sub.trial_ends) if "trial_ends" in data else sub.trial_ends
    if trial_ends and trial_ends < started:
        raise HTTPException(422, "The trial cannot end before the subscription starts.")

    if "price" in data:
        new_price = round(data.pop("price"), 2)
        if new_price != round(sub.price, 2):
            when = effective_on or today
            if when < started:
                raise HTTPException(422, "A price change cannot predate the subscription.")
            add_event(sub, "price_change", when, {"from": sub.price, "to": new_price, "currency": sub.currency})
            sub.price = new_price

    for key, value in data.items():
        if key in {"name", "category", "payment_method", "reason", "intended_outcome"} and isinstance(value, str):
            value = value.strip()
        if key == "important_content":
            value = [c.strip()[:120] for c in value if c.strip()]
        setattr(sub, key, value)

    if dependents is not None:
        sub.dependents = [Dependent(kind=d["kind"], label=d["label"].strip(), note=d.get("note", "").strip()) for d in dependents]

    if ("trial_ends" in data or "started" in data) and sub.status in ("trial", "active"):
        sub.status = status_for(sub.trial_ends, today)

    db.commit()
    return _detail(sub, Ctx.for_user(user, today))


@router.delete("/{sub_id}", status_code=204)
def delete(sub_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> None:
    db.delete(owned_subscription(db, user, sub_id))
    db.commit()


@router.post("/{sub_id}/usage", status_code=201)
def log_usage(
    sub_id: int,
    body: UsageIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
) -> dict:
    sub = owned_subscription(db, user, sub_id)
    when = body.on or today
    if when > today:
        raise HTTPException(422, "A use cannot be logged in the future.")
    add_event(sub, "usage", when, _iso_data(note=body.note.strip()))
    if sub.last_used_at is None or when > sub.last_used_at:
        sub.last_used_at = when
    db.commit()
    return _detail(sub, Ctx.for_user(user, today))


@router.post("/{sub_id}/notes", status_code=201)
def add_note(
    sub_id: int,
    body: NoteIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
) -> dict:
    sub = owned_subscription(db, user, sub_id)
    add_event(sub, "note", body.on or today, {"text": body.text.strip()})
    db.commit()
    return _detail(sub, Ctx.for_user(user, today))


@router.post("/{sub_id}/outcome", status_code=201)
def mark_outcome(
    sub_id: int,
    body: OutcomeIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
) -> dict:
    sub = owned_subscription(db, user, sub_id)
    when = body.on or today
    sub.purpose_completed_on = when
    add_event(sub, "outcome", when, _iso_data(text=body.text.strip()))
    db.commit()
    return _detail(sub, Ctx.for_user(user, today))


@router.get("/{sub_id}/checkpoint")
def checkpoint(
    sub_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
) -> dict:
    sub = owned_subscription(db, user, sub_id)
    ctx = Ctx.for_user(user, today)
    brief = engine.brief(build_facts(sub), today, ctx.th)
    if brief is None:
        raise HTTPException(404, "This subscription has no upcoming charge.")
    return {"subscription": serialize_subscription(sub, ctx), "brief": brief}


@router.post("/{sub_id}/decision", status_code=201)
def decide(
    sub_id: int,
    body: DecisionIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
) -> dict:
    sub = owned_subscription(db, user, sub_id)
    if sub.status == "cancelled":
        raise HTTPException(409, "This subscription is already cancelled.")
    review_on = body.review_on
    if body.decision == "review_later":
        review_on = review_on or today + timedelta(days=1)
        if review_on <= today:
            raise HTTPException(422, "Choose a review date after today.")
    add_event(
        sub,
        "decision",
        today,
        _iso_data(
            decision=body.decision,
            reason=body.reason.strip(),
            renewal_for=body.renewal_for,
            review_on=review_on if body.decision == "review_later" else None,
        ),
    )
    if body.decision == "keep" and body.renewal_for is None:
        sub.review_snoozed_until = today + timedelta(days=engine.KEEP_SNOOZE_DAYS)
    if body.decision == "pause":
        previous = sub.status
        sub.status = "paused"
        sub.paused_until = body.paused_until
        add_event(sub, "status", today, _iso_data(**{"from": previous, "to": "paused", "until": body.paused_until}))
    db.commit()
    return _detail(sub, Ctx.for_user(user, today))


@router.post("/{sub_id}/resume", status_code=201)
def resume(
    sub_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
) -> dict:
    sub = owned_subscription(db, user, sub_id)
    if sub.status != "paused":
        raise HTTPException(409, "Only a paused subscription can be resumed.")
    sub.status = status_for(sub.trial_ends, today)
    sub.paused_until = None
    add_event(sub, "status", today, {"from": "paused", "to": sub.status})
    db.commit()
    return _detail(sub, Ctx.for_user(user, today))


@router.get("/{sub_id}/simulation")
def simulation(
    sub_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
) -> dict:
    sub = owned_subscription(db, user, sub_id)
    ctx = Ctx.for_user(user, today)
    result = engine.simulate(build_facts(sub), today, ctx.th, ctx.to_display, ctx.display)
    return {"subscription": serialize_subscription(sub, ctx), "simulation": result}


@router.post("/{sub_id}/cancel", status_code=201)
def cancel(
    sub_id: int,
    body: CancelIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
) -> dict:
    sub = owned_subscription(db, user, sub_id)
    if sub.status == "cancelled":
        raise HTTPException(409, "This subscription is already cancelled.")
    facts = build_facts(sub)
    acknowledged = set(body.acknowledged)
    missing = [i["id"] for i in engine.cancellation_checklist(facts) if i["id"] not in acknowledged]
    if missing:
        raise HTTPException(409, {"message": "Finish the checklist before cancelling.", "missing": missing})
    nxt = engine.next_charge(facts, today)
    previous = sub.status
    add_event(
        sub,
        "decision",
        today,
        _iso_data(decision="cancel", reason=body.reason.strip(), renewal_for=nxt.on if nxt else None),
    )
    sub.status = "cancelled"
    sub.cancelled_on = today
    sub.paused_until = None
    add_event(sub, "status", today, {"from": previous, "to": "cancelled"})
    db.commit()
    return _detail(sub, Ctx.for_user(user, today))
