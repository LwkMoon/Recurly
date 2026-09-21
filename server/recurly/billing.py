"""Billing-interval arithmetic.

Charge dates are always computed from the anchor (the first charge), never by
repeatedly adding to the previous charge. That way a subscription anchored on
31 Jan charges on 28 Feb, then 31 Mar, instead of drifting to the 28th forever.
"""
from __future__ import annotations

import calendar
from collections.abc import Iterator
from datetime import date, timedelta

UNITS = ("day", "week", "month", "year")

_WEEKS_PER_MONTH = 52.1775 / 12
_DAYS_PER_MONTH = 365.25 / 12


def add_months(d: date, months: int) -> date:
    year, month0 = divmod(d.year * 12 + (d.month - 1) + months, 12)
    month = month0 + 1
    return date(year, month, min(d.day, calendar.monthrange(year, month)[1]))


def occurrence(anchor: date, every: int, unit: str, n: int) -> date:
    """The n-th charge counting from the anchor. n=0 is the anchor itself."""
    if unit == "day":
        return anchor + timedelta(days=every * n)
    if unit == "week":
        return anchor + timedelta(weeks=every * n)
    if unit == "month":
        return add_months(anchor, every * n)
    if unit == "year":
        return add_months(anchor, 12 * every * n)
    raise ValueError(f"unknown unit: {unit}")


def _first_index(anchor: date, every: int, unit: str, day: date) -> int:
    if day <= anchor:
        return 0
    if unit in ("day", "week"):
        step = every * (7 if unit == "week" else 1)
        return -(-(day - anchor).days // step)
    step_months = every * (12 if unit == "year" else 1)
    between = (day.year - anchor.year) * 12 + (day.month - anchor.month)
    n = max(0, between // step_months)
    while occurrence(anchor, every, unit, n) < day:
        n += 1
    return n


def next_on_or_after(anchor: date, every: int, unit: str, day: date) -> date:
    return occurrence(anchor, every, unit, _first_index(anchor, every, unit, day))


def occurrences_between(
    anchor: date, every: int, unit: str, start: date, end: date
) -> Iterator[date]:
    """Every charge date d with start <= d <= end."""
    n = _first_index(anchor, every, unit, start)
    while True:
        d = occurrence(anchor, every, unit, n)
        if d > end:
            return
        yield d
        n += 1


def monthly_equivalent(price: float, every: int, unit: str) -> float:
    """What one charge costs per month, on average. Shown as a rounded figure, never billed."""
    if unit == "day":
        return price * _DAYS_PER_MONTH / every
    if unit == "week":
        return price * _WEEKS_PER_MONTH / every
    if unit == "month":
        return price / every
    if unit == "year":
        return price / (12 * every)
    raise ValueError(f"unknown unit: {unit}")


_SHORTHAND = {
    (1, "day"): "daily",
    (1, "week"): "weekly",
    (1, "month"): "monthly",
    (3, "month"): "quarterly",
    (1, "year"): "yearly",
}


def cycle_label(every: int, unit: str) -> str:
    if (every, unit) in _SHORTHAND:
        return _SHORTHAND[(every, unit)]
    return f"every {every} {unit}{'s' if every != 1 else ''}"


def cycle_to_passport(every: int, unit: str) -> str | dict:
    if (every, unit) in _SHORTHAND:
        return _SHORTHAND[(every, unit)]
    return {"every": every, "unit": unit}


def cycle_from_passport(value: str | dict) -> tuple[int, str]:
    if isinstance(value, dict):
        return int(value["every"]), str(value["unit"])
    for (every, unit), label in _SHORTHAND.items():
        if label == value:
            return every, unit
    raise ValueError(f"unknown billing cycle: {value!r}")


def is_long_cycle(every: int, unit: str) -> bool:
    """Six months or longer. These need more notice before a renewal."""
    return unit == "year" or (unit == "month" and every >= 6)
