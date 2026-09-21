"""ORM rows -> engine facts -> JSON-ready dicts."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from . import billing, engine
from .currency import convert, merged_rates
from .models import Subscription, User


def _date(value: str | None) -> date | None:
    return date.fromisoformat(value) if value else None


@dataclass
class Ctx:
    today: date
    display: str
    rates: dict[str, float]
    th: engine.Thresholds

    @classmethod
    def for_user(cls, user: User, today: date) -> Ctx:
        return cls(
            today=today,
            display=user.display_currency,
            rates=merged_rates(user.rates),
            th=engine.Thresholds(user.checkpoint_days, user.trial_days, user.stale_days),
        )

    def to_display(self, amount: float, currency: str) -> float:
        return convert(amount, currency, self.display, self.rates)


def build_facts(sub: Subscription) -> engine.Facts:
    changes = sorted(
        (e for e in sub.events if e.kind == "price_change"), key=lambda e: (e.occurred_on, e.id)
    )
    initial = float(changes[0].data["from"]) if changes else sub.price
    points = [engine.PricePoint(sub.started, initial)] + [
        engine.PricePoint(e.occurred_on, float(e.data["to"])) for e in changes
    ]
    decisions = tuple(
        engine.DecisionFact(
            on=e.occurred_on,
            decision=e.data.get("decision", ""),
            reason=e.data.get("reason", ""),
            renewal_for=_date(e.data.get("renewal_for")),
            review_on=_date(e.data.get("review_on")),
        )
        for e in sub.events
        if e.kind == "decision"
    )
    notes = tuple(
        engine.NoteFact(on=e.occurred_on, text=e.data.get("text", ""))
        for e in sub.events
        if e.kind == "note"
    )
    return engine.Facts(
        id=sub.id,
        name=sub.name,
        status=sub.status,
        price=sub.price,
        currency=sub.currency,
        every=sub.interval_every,
        unit=sub.interval_unit,
        started=sub.started,
        trial_ends=sub.trial_ends,
        cancelled_on=sub.cancelled_on,
        reason=sub.reason,
        intended_outcome=sub.intended_outcome,
        intended_until=sub.intended_until,
        purpose_completed_on=sub.purpose_completed_on,
        last_used_at=sub.last_used_at,
        value_rating=sub.value_rating,
        difficulty=sub.cancellation_difficulty,
        manage_url=sub.manage_url,
        important_content=tuple(sub.important_content or ()),
        dependents=tuple(
            engine.DependentFact(d.id, d.kind, d.label, d.note) for d in sub.dependents
        ),
        price_points=tuple(points),
        decisions=decisions,
        notes=notes,
        review_snoozed_until=sub.review_snoozed_until,
    )


def serialize_subscription(sub: Subscription, ctx: Ctx, facts: engine.Facts | None = None) -> dict:
    f = facts or build_facts(sub)
    status = engine.effective_status(f, ctx.today)
    nxt = engine.next_charge(f, ctx.today)
    monthly = billing.monthly_equivalent(sub.price, sub.interval_every, sub.interval_unit)
    prices = engine.price_summary(f)
    return {
        "id": sub.id,
        "name": sub.name,
        "price": sub.price,
        "currency": sub.currency,
        "interval_every": sub.interval_every,
        "interval_unit": sub.interval_unit,
        "cycle_label": billing.cycle_label(sub.interval_every, sub.interval_unit),
        "started": sub.started,
        "trial_ends": sub.trial_ends,
        "status": sub.status,
        "effective_status": status,
        "cancelled_on": sub.cancelled_on,
        "paused_until": sub.paused_until,
        "category": sub.category,
        "payment_method": sub.payment_method,
        "manage_url": sub.manage_url,
        "reason": sub.reason,
        "intended_outcome": sub.intended_outcome,
        "intended_until": sub.intended_until,
        "purpose_completed_on": sub.purpose_completed_on,
        "cancellation_difficulty": sub.cancellation_difficulty,
        "value_rating": sub.value_rating,
        "last_used_at": sub.last_used_at,
        "days_since_use": engine.days_since_use(f, ctx.today),
        "important_content": list(sub.important_content or []),
        "dependents": [
            {"id": d.id, "kind": d.kind, "label": d.label, "note": d.note} for d in sub.dependents
        ],
        "review_snoozed_until": sub.review_snoozed_until,
        "next_renewal": nxt.on if nxt else None,
        "next_kind": nxt.kind if nxt else None,
        "days_until": (nxt.on - ctx.today).days if nxt else None,
        "counted": status == "active",
        "monthly_native": round(monthly, 2),
        "monthly_display": round(ctx.to_display(monthly, sub.currency), 2),
        "annual_display": round(ctx.to_display(monthly * 12, sub.currency), 2),
        "price_initial": prices["initial"],
        "price_increase_pct": prices["increase_pct"],
        "price_changes": prices["changes"],
    }


def serialize_timeline(sub: Subscription) -> list[dict]:
    events = sorted(sub.events, key=lambda e: (e.occurred_on, e.created_at, e.id))
    return [{"id": e.id, "kind": e.kind, "on": e.occurred_on, "data": e.data} for e in events]


def serialize_price_history(sub: Subscription) -> dict:
    f = build_facts(sub)
    changes = sorted(
        (e for e in sub.events if e.kind == "price_change"), key=lambda e: (e.occurred_on, e.id)
    )
    return {
        "currency": sub.currency,
        "points": [{"on": p.on, "price": p.price} for p in f.price_points],
        "changes": [
            {
                "on": e.occurred_on,
                "from": e.data["from"],
                "to": e.data["to"],
                "delta": round(e.data["to"] - e.data["from"], 2),
                "pct": round((e.data["to"] - e.data["from"]) / e.data["from"] * 100, 1)
                if e.data["from"]
                else 0.0,
            }
            for e in changes
        ],
    }
