from datetime import date

from recurly import billing


def test_month_end_anchor_does_not_drift():
    a = date(2026, 1, 31)
    assert billing.occurrence(a, 1, "month", 1) == date(2026, 2, 28)
    assert billing.occurrence(a, 1, "month", 2) == date(2026, 3, 31)
    assert billing.occurrence(a, 1, "month", 3) == date(2026, 4, 30)


def test_next_on_or_after():
    a = date(2026, 1, 12)
    assert billing.next_on_or_after(a, 1, "month", date(2026, 9, 20)) == date(2026, 10, 12)
    assert billing.next_on_or_after(a, 1, "month", date(2026, 9, 12)) == date(2026, 9, 12)
    assert billing.next_on_or_after(a, 1, "month", date(2025, 1, 1)) == a


def test_custom_intervals():
    a = date(2026, 1, 1)
    assert billing.next_on_or_after(a, 6, "week", date(2026, 2, 1)) == date(2026, 2, 12)
    assert billing.next_on_or_after(a, 2, "year", date(2026, 6, 1)) == date(2028, 1, 1)
    assert billing.next_on_or_after(a, 45, "day", date(2026, 3, 1)) == date(2026, 4, 1)


def test_occurrences_between_is_inclusive():
    days = list(billing.occurrences_between(date(2026, 1, 1), 1, "week", date(2026, 1, 8), date(2026, 1, 22)))
    assert days == [date(2026, 1, 8), date(2026, 1, 15), date(2026, 1, 22)]


def test_monthly_equivalent():
    assert billing.monthly_equivalent(120, 1, "year") == 10
    assert billing.monthly_equivalent(30, 3, "month") == 10
    assert round(billing.monthly_equivalent(10, 1, "week"), 2) == 43.48


def test_cycle_labels_and_passport_round_trip():
    assert billing.cycle_label(1, "month") == "monthly"
    assert billing.cycle_label(6, "week") == "every 6 weeks"
    assert billing.cycle_from_passport(billing.cycle_to_passport(6, "week")) == (6, "week")
    assert billing.cycle_from_passport("quarterly") == (3, "month")
