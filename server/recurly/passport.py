"""Subscription Passport: a portable, human-readable JSON file per subscription.

See SCHEMA.md at the repo root for the format. `Passport` below is the source
of truth; schema/passport.v1.schema.json is generated from it.
"""
from __future__ import annotations

import io
import json
import re
import zipfile
from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator
from sqlalchemy.orm import Session

from . import billing
from .currency import CURRENCIES
from .models import Subscription, User
from .schemas import DependentIn, SubscriptionIn
from .services import add_event, create_subscription

PASSPORT_VERSION = 1


class CycleObject(BaseModel):
    every: int = Field(ge=1, le=365)
    unit: Literal["day", "week", "month", "year"]


class PassportDependency(BaseModel):
    kind: Literal["person", "project", "files", "storage", "other"] = "other"
    label: str = Field(min_length=1, max_length=80)
    note: str = Field(default="", max_length=300)

    @model_validator(mode="before")
    @classmethod
    def _shorthand(cls, v: Any) -> Any:
        return {"label": v} if isinstance(v, str) else v


class PassportPriceChange(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    date: date
    from_: float = Field(alias="from", ge=0)
    to: float = Field(ge=0)


class PassportNote(BaseModel):
    date: date
    text: str = Field(min_length=1, max_length=2000)


class PassportDecision(BaseModel):
    date: date
    decision: Literal["keep", "cancel", "pause", "review_later"]
    reason: str = Field(default="", max_length=2000)
    renewal_for: date | None = None
    review_on: date | None = None


class Passport(BaseModel):
    """One subscription, portable."""

    model_config = ConfigDict(extra="ignore")

    passport_version: Literal[1] = PASSPORT_VERSION
    name: str = Field(min_length=1, max_length=80)
    price: float = Field(ge=0, le=10_000_000)
    currency: str = "USD"
    billing_cycle: Literal["daily", "weekly", "monthly", "quarterly", "yearly"] | CycleObject = "monthly"
    started: date
    trial_ends: date | None = None
    status: Literal["active", "trial", "paused", "cancelled"] = "active"
    cancelled_on: date | None = None
    category: str = Field(default="", max_length=40)
    payment_method: str = Field(default="", max_length=80)
    manage_url: str = Field(default="", max_length=300)
    purpose: str = Field(default="", max_length=2000)
    intended_outcome: str = Field(default="", max_length=500)
    intended_until: date | None = None
    purpose_completed: date | None = None
    dependencies: list[PassportDependency] = Field(default_factory=list, max_length=30)
    important_content: list[str] = Field(default_factory=list, max_length=20)
    cancellation_difficulty: Literal["easy", "annoying", "phone_call"] = "easy"
    value_rating: int | None = Field(default=None, ge=1, le=5)
    last_used: date | None = None
    price_history: list[PassportPriceChange] = Field(default_factory=list)
    usage_log: list[date] = Field(default_factory=list)
    notes: list[PassportNote] = Field(default_factory=list)
    decision_history: list[PassportDecision] = Field(default_factory=list)

    @field_validator("currency")
    @classmethod
    def _currency(cls, v: str) -> str:
        v = v.upper()
        if v not in CURRENCIES:
            raise ValueError(f"unsupported currency: {v}")
        return v

    @field_validator("manage_url")
    @classmethod
    def _url(cls, v: str) -> str:
        if v and not re.match(r"^https?://", v):
            raise ValueError("must start with http:// or https://")
        return v


# --------------------------------------------------------------------------- export
def export_subscription(sub: Subscription) -> dict:
    changes = sorted((e for e in sub.events if e.kind == "price_change"), key=lambda e: (e.occurred_on, e.id))
    usage = sorted({e.occurred_on for e in sub.events if e.kind == "usage"})
    notes = [e for e in sub.events if e.kind == "note"]
    decisions = [e for e in sub.events if e.kind == "decision"]

    def iso(d: date | None) -> str | None:
        return d.isoformat() if d else None

    out: dict[str, Any] = {
        "passport_version": PASSPORT_VERSION,
        "name": sub.name,
        "price": sub.price,
        "currency": sub.currency,
        "billing_cycle": billing.cycle_to_passport(sub.interval_every, sub.interval_unit),
        "started": iso(sub.started),
        "trial_ends": iso(sub.trial_ends),
        "status": sub.status,
        "cancelled_on": iso(sub.cancelled_on),
        "category": sub.category,
        "payment_method": sub.payment_method,
        "manage_url": sub.manage_url,
        "purpose": sub.reason,
        "intended_outcome": sub.intended_outcome,
        "intended_until": iso(sub.intended_until),
        "purpose_completed": iso(sub.purpose_completed_on),
        "dependencies": [
            {"kind": d.kind, "label": d.label, **({"note": d.note} if d.note else {})}
            for d in sub.dependents
        ],
        "important_content": list(sub.important_content or []),
        "cancellation_difficulty": sub.cancellation_difficulty,
        "value_rating": sub.value_rating,
        "last_used": iso(sub.last_used_at),
        "price_history": [
            {"date": iso(e.occurred_on), "from": e.data["from"], "to": e.data["to"]} for e in changes
        ],
        "usage_log": [iso(d) for d in usage],
        "notes": [{"date": iso(e.occurred_on), "text": e.data.get("text", "")} for e in notes],
        "decision_history": [
            {
                "date": iso(e.occurred_on),
                "decision": e.data.get("decision"),
                "reason": e.data.get("reason", ""),
                **({"renewal_for": e.data["renewal_for"]} if e.data.get("renewal_for") else {}),
                **({"review_on": e.data["review_on"]} if e.data.get("review_on") else {}),
            }
            for e in decisions
        ],
    }
    return out


def to_json(data: Any) -> str:
    return json.dumps(data, indent=2, ensure_ascii=False) + "\n"


def slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return slug or "subscription"


def export_zip(subs: list[Subscription]) -> bytes:
    buf = io.BytesIO()
    used: dict[str, int] = {}
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for sub in sorted(subs, key=lambda s: s.name.lower()):
            base = slugify(sub.name)
            used[base] = used.get(base, 0) + 1
            stem = base if used[base] == 1 else f"{base}-{used[base]}"
            zf.writestr(f"passports/{stem}.passport.json", to_json(export_subscription(sub)))
    return buf.getvalue()


# --------------------------------------------------------------------------- import
def _matches(existing: Subscription, p: Passport) -> bool:
    return existing.name.strip().lower() == p.name.strip().lower() and existing.started == p.started


def import_passport(db: Session, user: User, p: Passport, today: date) -> Subscription:
    every, unit = billing.cycle_from_passport(
        p.billing_cycle.model_dump() if isinstance(p.billing_cycle, CycleObject) else p.billing_cycle
    )
    body = SubscriptionIn(
        name=p.name,
        price=p.price,
        currency=p.currency,
        interval_every=every,
        interval_unit=unit,
        started=p.started,
        trial_ends=p.trial_ends,
        category=p.category,
        payment_method=p.payment_method,
        manage_url=p.manage_url,
        reason=p.purpose,
        intended_outcome=p.intended_outcome,
        intended_until=p.intended_until,
        cancellation_difficulty=p.cancellation_difficulty,
        value_rating=p.value_rating,
        important_content=p.important_content,
        dependents=[DependentIn(kind=d.kind, label=d.label, note=d.note) for d in p.dependencies],
    )
    sub = create_subscription(db, user, body, today)

    # The passport is the record of truth for status, so overwrite what create inferred.
    sub.status = p.status
    sub.cancelled_on = p.cancelled_on
    sub.purpose_completed_on = p.purpose_completed

    for change in p.price_history:
        add_event(sub, "price_change", change.date, {"from": change.from_, "to": change.to, "currency": p.currency})
    for day in p.usage_log:
        add_event(sub, "usage", day, {})
    for note in p.notes:
        add_event(sub, "note", note.date, {"text": note.text})
    for dec in p.decision_history:
        data: dict[str, Any] = {"decision": dec.decision, "reason": dec.reason}
        if dec.renewal_for:
            data["renewal_for"] = dec.renewal_for.isoformat()
        if dec.review_on:
            data["review_on"] = dec.review_on.isoformat()
        add_event(sub, "decision", dec.date, data)

    last = p.last_used or (max(p.usage_log) if p.usage_log else None)
    sub.last_used_at = last
    db.flush()
    return sub


def import_many(db: Session, user: User, raw: list[dict], mode: str, today: date) -> dict:
    existing = list(user.subscriptions)
    result: dict[str, list] = {"imported": [], "replaced": [], "skipped": [], "errors": []}
    for index, item in enumerate(raw):
        label = item.get("name") if isinstance(item, dict) else None
        try:
            p = Passport.model_validate(item)
        except ValidationError as exc:
            first = exc.errors()[0]
            where = ".".join(str(x) for x in first["loc"]) or "passport"
            result["errors"].append({"index": index, "name": label, "message": f"{where}: {first['msg']}"})
            continue
        duplicate = next((s for s in existing if _matches(s, p)), None)
        if duplicate and mode == "skip":
            result["skipped"].append({"index": index, "name": p.name, "reason": "already exists"})
            continue
        replaced = False
        if duplicate and mode == "replace":
            db.delete(duplicate)
            existing.remove(duplicate)
            db.flush()
            replaced = True
        sub = import_passport(db, user, p, today)
        existing.append(sub)
        (result["replaced"] if replaced else result["imported"]).append({"id": sub.id, "name": sub.name})
    return result


def json_schema() -> dict:
    schema = Passport.model_json_schema(by_alias=True)
    schema["$schema"] = "https://json-schema.org/draft/2020-12/schema"
    schema["$id"] = "https://github.com/recurly-app/recurly/schema/passport.v1.schema.json"
    schema["title"] = "Recurly Subscription Passport (v1)"
    return schema
