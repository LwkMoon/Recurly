"""The decision engine.

Every rule that decides what Recurly surfaces lives in this file, as plain
functions over plain data. There is no scoring model and nothing learned:
each output says which fact produced it. If you disagree with a rule, change
the constant or the function and the whole app follows.

The engine never touches the database. Callers hand it a `Facts` snapshot.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from typing import NamedTuple

from . import billing
from .currency import money

# ---------------------------------------------------------------------------
# Rules. These are the numbers the engine uses. Nothing else is hidden.
# ---------------------------------------------------------------------------
LONG_CYCLE_WINDOW_DAYS = 21  # yearly-ish plans need more notice than monthly ones
KEEP_SNOOZE_DAYS = 90  # after "keep" on a review item, stay quiet this long
NEVER_USED_GRACE_DAYS = 30  # a new subscription is not "unused" before this
PRICE_RISE_NOTABLE_PCT = 10.0  # a rise worth listing in the cancellation case
RECENT_USE_DAYS = 14
LOW_VALUE_RATING = 2
HIGH_VALUE_RATING = 4


@dataclass(frozen=True)
class Thresholds:
    checkpoint_days: int = 7  # user setting: notice before a normal renewal
    trial_days: int = 3  # user setting: notice before a trial converts
    stale_days: int = 45  # user setting: how long without use counts as quiet


@dataclass(frozen=True)
class PricePoint:
    on: date
    price: float  # the price in effect from this date


@dataclass(frozen=True)
class DecisionFact:
    on: date
    decision: str  # keep | cancel | pause | review_later
    reason: str
    renewal_for: date | None
    review_on: date | None


@dataclass(frozen=True)
class NoteFact:
    on: date
    text: str


@dataclass(frozen=True)
class DependentFact:
    id: int
    kind: str  # person | project | files | storage | other
    label: str
    note: str


@dataclass(frozen=True)
class Facts:
    id: int
    name: str
    status: str  # stored status: active | trial | paused | cancelled
    price: float
    currency: str
    every: int
    unit: str
    started: date
    trial_ends: date | None
    cancelled_on: date | None
    reason: str
    intended_outcome: str
    intended_until: date | None
    purpose_completed_on: date | None
    last_used_at: date | None
    value_rating: int | None
    difficulty: str  # easy | annoying | phone_call
    manage_url: str
    important_content: tuple[str, ...]
    dependents: tuple[DependentFact, ...]
    price_points: tuple[PricePoint, ...]  # ascending; first is the price at signup
    decisions: tuple[DecisionFact, ...]
    notes: tuple[NoteFact, ...]
    review_snoozed_until: date | None


class NextCharge(NamedTuple):
    on: date
    kind: str  # renewal | trial_end


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------
def _days(n: int) -> str:
    return f"{n} day" if n == 1 else f"{n} days"


def _ago(n: int) -> str:
    if n <= 0:
        return "today"
    return f"{_days(n)} ago"


def _quote(text: str, limit: int = 160) -> str:
    """A reason in curly quotes, cut at a word if long, with its full stop inside the quote."""
    t = " ".join(text.split())
    if len(t) > limit:
        t = t[:limit].rsplit(" ", 1)[0].rstrip(",;:") + "\u2026"
    elif t[-1:] not in ".!?\u2026":
        t += "."
    return f"\u201c{t}\u201d"


def _d(value: date) -> str:
    return f"{value.day} {value:%b %Y}"


def effective_status(f: Facts, today: date) -> str:
    """A trial whose end date has passed is treated as a normal, paying subscription."""
    if f.status == "trial" and (f.trial_ends is None or f.trial_ends <= today):
        return "active"
    return f.status


def billing_anchor(f: Facts) -> date:
    return f.trial_ends or f.started


def next_charge(f: Facts, today: date) -> NextCharge | None:
    status = effective_status(f, today)
    if status in ("paused", "cancelled"):
        return None
    on = billing.next_on_or_after(billing_anchor(f), f.every, f.unit, today)
    return NextCharge(on, "trial_end" if status == "trial" else "renewal")


def days_since_use(f: Facts, today: date) -> int | None:
    if f.last_used_at is None:
        return None
    return max(0, (today - f.last_used_at).days)


def price_on(f: Facts, day: date) -> float:
    price = f.price_points[0].price
    for point in f.price_points:
        if point.on <= day:
            price = point.price
    return price


def price_summary(f: Facts) -> dict:
    initial = f.price_points[0].price
    diff = round(f.price - initial, 2)
    pct = round((f.price - initial) / initial * 100, 1) if initial > 0 else 0.0
    return {
        "initial": initial,
        "current": f.price,
        "increase": diff,
        "increase_pct": pct,
        "changes": max(0, len(f.price_points) - 1),
    }


def paid_to_date(f: Facts, today: date) -> float:
    """An estimate: every charge date up to today, at the price in effect that day.

    It ignores pauses and any discounts, so the UI labels it as an estimate.
    """
    if f.status == "trial" and f.trial_ends and f.trial_ends > today:
        return 0.0
    end = min(today, f.cancelled_on) if f.cancelled_on else today
    anchor = billing_anchor(f)
    if end < anchor:
        return 0.0
    total = 0.0
    for day in billing.occurrences_between(anchor, f.every, f.unit, anchor, end):
        total += price_on(f, day)
    return round(total, 2)


def last_note(f: Facts) -> NoteFact | None:
    return max(f.notes, key=lambda n: n.on, default=None)


# ---------------------------------------------------------------------------
# Renewal checkpoints
# ---------------------------------------------------------------------------
def checkpoint_window(f: Facts, today: date, th: Thresholds) -> int:
    """How many days before a charge a decision is asked for."""
    if effective_status(f, today) == "trial":
        return th.trial_days
    if billing.is_long_cycle(f.every, f.unit):
        return max(th.checkpoint_days, LONG_CYCLE_WINDOW_DAYS)
    return th.checkpoint_days


def checkpoint_state(f: Facts, today: date, th: Thresholds) -> dict | None:
    """Is a decision due? A checkpoint is open when

    1. the next charge is within the window, and
    2. no keep / pause / cancel decision has been recorded for that charge, and
    3. any "review later" postponement has run out.
    """
    nxt = next_charge(f, today)
    if nxt is None:
        return None
    window = checkpoint_window(f, today, th)
    days_until = (nxt.on - today).days
    for_this = [d for d in f.decisions if d.renewal_for == nxt.on]
    resolved = next(
        (d for d in reversed(for_this) if d.decision in ("keep", "pause", "cancel")), None
    )
    postponed = [d for d in for_this if d.decision == "review_later" and d.review_on]
    hidden_until = max((d.review_on for d in postponed if d.review_on), default=None)
    if hidden_until is not None and hidden_until <= today:
        hidden_until = None
    is_open = days_until <= window and resolved is None and hidden_until is None
    return {
        "open": is_open,
        "due_on": nxt.on,
        "kind": nxt.kind,
        "days_until": days_until,
        "window_days": window,
        "resolved": resolved.decision if resolved else None,
        "hidden_until": hidden_until,
    }


def brief(f: Facts, today: date, th: Thresholds) -> dict | None:
    """The facts shown on a checkpoint: the original reason, time since use,
    what the price has done, and the last thing you wrote down."""
    state = checkpoint_state(f, today, th)
    if state is None:
        return None
    since_use = days_since_use(f, today)
    note = last_note(f)
    decided = max(f.decisions, key=lambda d: d.on, default=None)
    return {
        **state,
        "reason": f.reason,
        "intended_outcome": f.intended_outcome,
        "intended_until": f.intended_until,
        "purpose_completed_on": f.purpose_completed_on,
        "last_used_at": f.last_used_at,
        "days_since_use": since_use,
        "never_used": f.last_used_at is None,
        "days_subscribed": max(0, (today - f.started).days),
        "price": price_summary(f),
        "paid_to_date": paid_to_date(f, today),
        "last_note": {"on": note.on, "text": note.text} if note else None,
        "last_decision": (
            {"on": decided.on, "decision": decided.decision, "reason": decided.reason}
            if decided
            else None
        ),
        "difficulty": f.difficulty,
        "dependents": [{"id": d.id, "kind": d.kind, "label": d.label} for d in f.dependents],
    }


# ---------------------------------------------------------------------------
# Simulate cancellation
# ---------------------------------------------------------------------------
_DEPENDENT_STEPS = {
    "person": ("Tell {label} it is ending", "They use it or are covered by it. Tell them before access ends."),
    "files": ("Copy {label} somewhere else", "Files kept here can become unreachable or be deleted after cancelling."),
    "storage": ("Move {label} elsewhere", "Storage usually drops to a free tier and can stop syncing."),
    "project": ("Check that {label} does not need it", "Confirm nothing in the project breaks without it."),
    "other": ("Deal with {label}", "Something relies on this subscription."),
}


def cancellation_checklist(f: Facts) -> list[dict]:
    """Everything to sort out before confirming. The server refuses a cancellation
    until every item here has been acknowledged."""
    items: list[dict] = []
    for dep in f.dependents:
        label, detail = _DEPENDENT_STEPS.get(dep.kind, _DEPENDENT_STEPS["other"])
        items.append(
            {
                "id": f"dependent-{dep.id}",
                "kind": "dependent",
                "label": label.format(label=dep.label),
                "detail": dep.note or detail,
            }
        )
    for i, content in enumerate(f.important_content):
        items.append(
            {
                "id": f"content-{i}",
                "kind": "content",
                "label": f"Keep a copy of {content}",
                "detail": "Content tied to a subscription can be locked or removed once it ends.",
            }
        )
    if f.difficulty == "phone_call":
        items.append(
            {
                "id": "method",
                "kind": "method",
                "label": "Set aside time for the phone call",
                "detail": "Ask for a confirmation number or a written confirmation.",
            }
        )
    elif f.difficulty == "annoying":
        items.append(
            {
                "id": "method",
                "kind": "method",
                "label": "Expect retention offers and extra steps",
                "detail": "Save the confirmation screen or email once it goes through.",
            }
        )
    return items


def _charge_phrase(f: Facts) -> str:
    amount = money(f.price, f.currency)
    cycle = billing.cycle_label(f.every, f.unit)
    return f"{amount} charge {cycle}" if cycle.startswith("every") else f"{amount} {cycle} charge"


def simulate(
    f: Facts,
    today: date,
    th: Thresholds,
    to_display: Callable[[float, str], float],
    display_currency: str,
) -> dict:
    status = effective_status(f, today)
    nxt = next_charge(f, today)
    monthly = billing.monthly_equivalent(f.price, f.every, f.unit)
    annual = monthly * 12
    since_use = days_since_use(f, today)
    prices = price_summary(f)

    # What the person wrote at the time, and what they have said since.
    current_reason: dict | None = None
    latest_keep = max((d for d in f.decisions if d.decision == "keep" and d.reason), key=lambda d: d.on, default=None)
    note = last_note(f)
    candidates = [c for c in (
        {"source": "decision", "on": latest_keep.on, "text": latest_keep.reason} if latest_keep else None,
        {"source": "note", "on": note.on, "text": note.text} if note else None,
    ) if c]
    if candidates:
        current_reason = max(candidates, key=lambda c: c["on"])

    toward_cancelling: list[dict] = []
    toward_keeping: list[dict] = []

    if f.intended_until and f.intended_until < today:
        toward_cancelling.append({"basis": "intended_until", "text": f"The intended end date, {_d(f.intended_until)}, passed {_days((today - f.intended_until).days)} ago."})
    if f.purpose_completed_on:
        toward_cancelling.append({"basis": "purpose_completed_on", "text": f"You marked the intended outcome as done on {_d(f.purpose_completed_on)}."})
    if since_use is not None and since_use >= th.stale_days:
        toward_cancelling.append({"basis": "last_used_at", "text": f"Last used {_ago(since_use)}."})
    elif since_use is None and (today - f.started).days >= NEVER_USED_GRACE_DAYS and status != "trial":
        toward_cancelling.append({"basis": "last_used_at", "text": f"No use has been logged in the {_days((today - f.started).days)} since subscribing."})
    if prices["increase_pct"] >= PRICE_RISE_NOTABLE_PCT:
        toward_cancelling.append({"basis": "price_history", "text": f"The price has risen {prices['increase_pct']:g}% since you joined, from {money(prices['initial'], f.currency)} to {money(f.price, f.currency)}."})
    if f.value_rating is not None and f.value_rating <= LOW_VALUE_RATING:
        toward_cancelling.append({"basis": "value_rating", "text": f"You rated its value {f.value_rating} out of 5."})

    if f.dependents:
        names = ", ".join(d.label for d in f.dependents)
        toward_keeping.append({"basis": "dependents", "text": f"Others rely on it: {names}."})
    if f.important_content:
        toward_keeping.append({"basis": "important_content", "text": f"Content tied to it: {', '.join(f.important_content)}."})
    if since_use is not None and since_use <= RECENT_USE_DAYS:
        toward_keeping.append({"basis": "last_used_at", "text": f"Used {_ago(since_use)}."})
    if f.value_rating is not None and f.value_rating >= HIGH_VALUE_RATING:
        toward_keeping.append({"basis": "value_rating", "text": f"You rated its value {f.value_rating} out of 5."})
    if f.intended_until and f.intended_until >= today and not f.purpose_completed_on:
        toward_keeping.append({"basis": "intended_until", "text": f"The intended end date, {_d(f.intended_until)}, has not arrived."})

    # A short account of the situation. It states facts and draws no conclusion.
    parts: list[str] = []
    if status == "trial" and f.trial_ends:
        parts.append(f"Cancelling before {_d(f.trial_ends)} means this trial never becomes a {_charge_phrase(f)}.")
    elif nxt:
        parts.append(f"Cancelling {f.name} would end a {_charge_phrase(f)}. The next one, on {_d(nxt.on)}, would not happen.")
    else:
        parts.append(f"{f.name} is not currently charging.")
    parts.append(f"Over twelve months that is {money(annual, f.currency)}.")
    if f.reason:
        parts.append(f"You subscribed for: {_quote(f.reason)}")
    else:
        parts.append("No reason was recorded when it was added.")
    if since_use is None:
        parts.append("No use has been logged.")
    else:
        parts.append(f"It was last used {_ago(since_use)}.")
    if f.dependents:
        parts.append(f"{len(f.dependents)} {'thing depends' if len(f.dependents) == 1 else 'things depend'} on it.")
    if nxt and status != "trial":
        parts.append(f"Access usually runs to the end of the period already paid, here {_d(nxt.on)}.")

    checklist = cancellation_checklist(f)
    return {
        "subscription_id": f.id,
        "name": f.name,
        "status": status,
        "saved": {
            "monthly": round(to_display(monthly, f.currency), 2),
            "annual": round(to_display(annual, f.currency), 2),
            "display_currency": display_currency,
            "native_monthly": round(monthly, 2),
            "native_annual": round(annual, 2),
            "native_currency": f.currency,
        },
        "first_charge_avoided_on": nxt.on if nxt else None,
        "access_until": nxt.on if nxt and status != "trial" else None,
        "trial_ends": f.trial_ends if status == "trial" else None,
        "lost_content": list(f.important_content),
        "dependents": [{"id": d.id, "kind": d.kind, "label": d.label, "note": d.note} for d in f.dependents],
        "reasons": {"original": f.reason, "intended_outcome": f.intended_outcome, "current": current_reason},
        "case": {"summary": " ".join(parts), "toward_cancelling": toward_cancelling, "toward_keeping": toward_keeping},
        "difficulty": f.difficulty,
        "manage_url": f.manage_url,
        "checklist": checklist,
        "requires_checklist": bool(checklist),
        "paid_to_date": paid_to_date(f, today),
        "price": prices,
    }


# ---------------------------------------------------------------------------
# "Why do I still have this?"
# ---------------------------------------------------------------------------
def stale_signals(f: Facts, today: date, th: Thresholds) -> dict | None:
    """A subscription is surfaced when all of these hold:

    - it is active (not a trial, not paused, not cancelled),
    - its purpose looks complete: an intended end date has passed, or you marked
      the outcome as done,
    - it has gone quiet: no logged use for `stale_days` (counting from the
      start date if a use was never logged),
    - and it has not been kept in the last KEEP_SNOOZE_DAYS.

    Without an intended end date or a "done" mark, Recurly has no evidence the
    purpose is complete, so it stays out of the list.
    """
    if effective_status(f, today) != "active":
        return None
    if f.review_snoozed_until and f.review_snoozed_until > today:
        return None

    purpose: dict | None = None
    if f.purpose_completed_on:
        purpose = {"signal": "marked_done", "on": f.purpose_completed_on, "text": f"You marked the outcome as done on {_d(f.purpose_completed_on)}."}
    elif f.intended_until and f.intended_until < today:
        purpose = {"signal": "end_date_passed", "on": f.intended_until, "text": f"The intended end date, {_d(f.intended_until)}, passed {_days((today - f.intended_until).days)} ago."}
    if purpose is None:
        return None

    since_use = days_since_use(f, today)
    idle = since_use if since_use is not None else (today - f.started).days
    if idle < th.stale_days:
        return None
    usage_text = (
        f"Last used {_ago(since_use)}."
        if since_use is not None
        else f"No use has been logged since subscribing {_days(idle)} ago."
    )
    return {
        "purpose": purpose,
        "usage": {"days_idle": idle, "never_logged": since_use is None, "text": usage_text},
        "rule": f"Purpose complete, and idle for at least {th.stale_days} days.",
    }
