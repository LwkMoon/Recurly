"""Database schema.

Everything a subscription accumulates over its life (price changes, usage,
notes, decisions) is an `Event`. The timeline, the price history and the
passport's decision history are all views over that one table.
"""
from __future__ import annotations

from datetime import UTC, date, datetime

from sqlalchemy import JSON, Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    display_currency: Mapped[str] = mapped_column(String(3), default="USD")
    checkpoint_days: Mapped[int] = mapped_column(Integer, default=7)
    trial_days: Mapped[int] = mapped_column(Integer, default=3)
    stale_days: Mapped[int] = mapped_column(Integer, default=45)
    review_every_days: Mapped[int] = mapped_column(Integer, default=30)
    last_review_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    rates: Mapped[dict] = mapped_column(JSON, default=dict)  # units per 1 USD, user overrides

    subscriptions: Mapped[list[Subscription]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class Session(Base):
    __tablename__ = "sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime)


class Subscription(Base):
    __tablename__ = "subscriptions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)

    # tracking
    name: Mapped[str] = mapped_column(String(80))
    price: Mapped[float] = mapped_column(Float)
    currency: Mapped[str] = mapped_column(String(3))
    interval_every: Mapped[int] = mapped_column(Integer, default=1)
    interval_unit: Mapped[str] = mapped_column(String(5), default="month")
    started: Mapped[date] = mapped_column(Date)
    trial_ends: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(10), default="active")
    cancelled_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    paused_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    category: Mapped[str] = mapped_column(String(40), default="")
    payment_method: Mapped[str] = mapped_column(String(80), default="")
    manage_url: Mapped[str] = mapped_column(String(300), default="")

    # the black box
    reason: Mapped[str] = mapped_column(Text, default="")
    intended_outcome: Mapped[str] = mapped_column(Text, default="")
    intended_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    purpose_completed_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    cancellation_difficulty: Mapped[str] = mapped_column(String(12), default="easy")
    value_rating: Mapped[int | None] = mapped_column(Integer, nullable=True)
    last_used_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    important_content: Mapped[list] = mapped_column(JSON, default=list)
    review_snoozed_until: Mapped[date | None] = mapped_column(Date, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    user: Mapped[User] = relationship(back_populates="subscriptions")
    dependents: Mapped[list[Dependent]] = relationship(
        back_populates="subscription",
        cascade="all, delete-orphan",
        order_by="Dependent.id",
        lazy="selectin",
    )
    events: Mapped[list[Event]] = relationship(
        back_populates="subscription",
        cascade="all, delete-orphan",
        order_by="Event.occurred_on, Event.id",
        lazy="selectin",
    )


class Dependent(Base):
    """Something that relies on a subscription: a person, project, files, storage."""

    __tablename__ = "dependents"

    id: Mapped[int] = mapped_column(primary_key=True)
    subscription_id: Mapped[int] = mapped_column(
        ForeignKey("subscriptions.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(10), default="other")
    label: Mapped[str] = mapped_column(String(80))
    note: Mapped[str] = mapped_column(String(300), default="")

    subscription: Mapped[Subscription] = relationship(back_populates="dependents")


class Event(Base):
    __tablename__ = "events"

    id: Mapped[int] = mapped_column(primary_key=True)
    subscription_id: Mapped[int] = mapped_column(
        ForeignKey("subscriptions.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(16))
    occurred_on: Mapped[date] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    data: Mapped[dict] = mapped_column(JSON, default=dict)

    subscription: Mapped[Subscription] = relationship(back_populates="events")
