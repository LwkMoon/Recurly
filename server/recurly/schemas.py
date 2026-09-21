"""Request bodies."""
from __future__ import annotations

import re
from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from .billing import UNITS
from .currency import CURRENCIES

Difficulty = Literal["easy", "annoying", "phone_call"]
Unit = Literal["day", "week", "month", "year"]
DependentKind = Literal["person", "project", "files", "storage", "other"]
Decision = Literal["keep", "cancel", "pause", "review_later"]

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=200)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if not _EMAIL.match(v):
            raise ValueError("enter a valid email address")
        return v


class Registration(Credentials):
    password: str = Field(min_length=10, max_length=200)


class DependentIn(BaseModel):
    kind: DependentKind = "other"
    label: str = Field(min_length=1, max_length=80)
    note: str = Field(default="", max_length=300)


def _check_currency(v: str) -> str:
    v = v.upper()
    if v not in CURRENCIES:
        raise ValueError(f"unsupported currency: {v}")
    return v


def _check_url(v: str) -> str:
    v = v.strip()
    if v and not re.match(r"^https?://", v):
        raise ValueError("must start with http:// or https://")
    return v


class SubscriptionIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    price: float = Field(ge=0, le=10_000_000)
    currency: str = "USD"
    interval_every: int = Field(default=1, ge=1, le=365)
    interval_unit: Unit = "month"
    started: date
    trial_ends: date | None = None
    category: str = Field(default="", max_length=40)
    payment_method: str = Field(default="", max_length=80)
    manage_url: str = Field(default="", max_length=300)
    reason: str = Field(default="", max_length=2000)
    intended_outcome: str = Field(default="", max_length=500)
    intended_until: date | None = None
    cancellation_difficulty: Difficulty = "easy"
    value_rating: int | None = Field(default=None, ge=1, le=5)
    important_content: list[str] = Field(default_factory=list, max_length=20)
    dependents: list[DependentIn] = Field(default_factory=list, max_length=30)

    _cur = field_validator("currency")(_check_currency)
    _url = field_validator("manage_url")(_check_url)

    @field_validator("important_content")
    @classmethod
    def _content(cls, v: list[str]) -> list[str]:
        return [c.strip()[:120] for c in v if c.strip()]


class SubscriptionPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    price: float | None = Field(default=None, ge=0, le=10_000_000)
    currency: str | None = None
    interval_every: int | None = Field(default=None, ge=1, le=365)
    interval_unit: Unit | None = None
    started: date | None = None
    trial_ends: date | None = None
    category: str | None = Field(default=None, max_length=40)
    payment_method: str | None = Field(default=None, max_length=80)
    manage_url: str | None = Field(default=None, max_length=300)
    reason: str | None = Field(default=None, max_length=2000)
    intended_outcome: str | None = Field(default=None, max_length=500)
    intended_until: date | None = None
    purpose_completed_on: date | None = None
    cancellation_difficulty: Difficulty | None = None
    value_rating: int | None = Field(default=None, ge=1, le=5)
    important_content: list[str] | None = Field(default=None, max_length=20)
    dependents: list[DependentIn] | None = Field(default=None, max_length=30)
    price_effective_on: date | None = None

    @field_validator("currency")
    @classmethod
    def _cur(cls, v: str | None) -> str | None:
        return _check_currency(v) if v else v

    @field_validator("manage_url")
    @classmethod
    def _url(cls, v: str | None) -> str | None:
        return _check_url(v) if v else v


class UsageIn(BaseModel):
    on: date | None = None
    note: str = Field(default="", max_length=300)


class NoteIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    on: date | None = None


class OutcomeIn(BaseModel):
    on: date | None = None
    text: str = Field(default="", max_length=300)


class DecisionIn(BaseModel):
    decision: Literal["keep", "pause", "review_later"]
    reason: str = Field(default="", max_length=2000)
    renewal_for: date | None = None
    review_on: date | None = None
    paused_until: date | None = None


class CancelIn(BaseModel):
    acknowledged: list[str] = Field(default_factory=list)
    reason: str = Field(default="", max_length=2000)


class SettingsPatch(BaseModel):
    display_currency: str | None = None
    checkpoint_days: int | None = Field(default=None, ge=1, le=60)
    trial_days: int | None = Field(default=None, ge=1, le=30)
    stale_days: int | None = Field(default=None, ge=7, le=365)
    review_every_days: int | None = Field(default=None, ge=7, le=365)
    rates: dict[str, float] | None = None

    @field_validator("display_currency")
    @classmethod
    def _cur(cls, v: str | None) -> str | None:
        return _check_currency(v) if v else v

    @field_validator("rates")
    @classmethod
    def _rates(cls, v: dict[str, float] | None) -> dict[str, float] | None:
        if v is None:
            return v
        for code, rate in v.items():
            if code not in CURRENCIES:
                raise ValueError(f"unsupported currency: {code}")
            if rate <= 0:
                raise ValueError("rates must be greater than zero")
        return v


class PassportImportIn(BaseModel):
    passports: list[dict] = Field(max_length=500)
    mode: Literal["skip", "replace", "copy"] = "skip"


class CsvIn(BaseModel):
    csv: str = Field(max_length=2_000_000)


assert set(UNITS) == {"day", "week", "month", "year"}
