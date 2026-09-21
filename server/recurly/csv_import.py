"""Optional, user-initiated import of a bank or card statement CSV.

Nothing is stored. The CSV is read, recurring charges are proposed, and the
person decides which to add. The detection rules are the constants below.
"""
from __future__ import annotations

import csv
import io
import re
import statistics
from collections import defaultdict
from datetime import date, datetime

MIN_CHARGES = 3  # for weekly / monthly / quarterly cadences
MIN_CHARGES_YEARLY = 2
CADENCES = [  # (unit, every, expected gap in days, tolerance in days)
    ("week", 1, 7, 1),
    ("week", 2, 14, 2),
    ("month", 1, 30.5, 3),
    ("month", 3, 91, 6),
    ("month", 6, 182, 8),
    ("year", 1, 365, 8),
]
GAP_AGREEMENT = 0.7  # share of gaps that must sit near the cadence
AMOUNT_AGREEMENT = 0.6  # share of amounts within 20% of the median

_DATE_KEYS = ("transaction date", "posting date", "posted date", "date", "posted")
_DESC_KEYS = ("description", "merchant", "payee", "details", "name", "memo", "narrative")
_AMOUNT_KEYS = ("amount", "debit", "withdrawal", "withdrawals", "value", "paid out")
_STOP = {
    "pos", "purchase", "card", "debit", "credit", "payment", "www", "com", "net", "org",
    "paypal", "recurring", "autopay", "the", "inc", "llc", "ltd", "bill", "sq", "tst", "pp",
}
_FORMATS = ["%Y-%m-%d", "%Y/%m/%d", "%d %b %Y", "%d-%b-%Y", "%m/%d/%Y", "%d/%m/%Y", "%m-%d-%Y", "%d-%m-%Y", "%m/%d/%y", "%d/%m/%y"]


def _find(header: list[str], keys: tuple[str, ...]) -> int | None:
    lowered = [h.strip().lower() for h in header]
    for key in keys:
        if key in lowered:
            return lowered.index(key)
    for key in keys:
        for i, h in enumerate(lowered):
            if key in h:
                return i
    return None


def _amount(raw: str) -> float | None:
    cleaned = re.sub(r"[^\d.,\-()]", "", raw.strip())
    if not cleaned:
        return None
    negative = cleaned.startswith("-") or (cleaned.startswith("(") and cleaned.endswith(")"))
    cleaned = cleaned.strip("-()")
    if "," in cleaned and "." in cleaned:
        cleaned = cleaned.replace(",", "") if cleaned.rfind(".") > cleaned.rfind(",") else cleaned.replace(".", "").replace(",", ".")
    elif "," in cleaned:
        head, _, tail = cleaned.rpartition(",")
        cleaned = f"{head.replace(',', '')}.{tail}" if len(tail) == 2 else cleaned.replace(",", "")
    try:
        value = float(cleaned)
    except ValueError:
        return None
    return -value if negative else value


def _pick_format(samples: list[str], day_first: bool) -> str | None:
    """First format that reads every sample. A file that reads both ways (01/03/2026)
    is taken as day-first when it uses semicolons, which is how European banks export."""
    formats = list(_FORMATS)
    if day_first:
        formats.sort(key=lambda f: 0 if f.startswith("%d/") else 1)
    for fmt in formats:
        try:
            for s in samples:
                datetime.strptime(s, fmt)
            return fmt
        except ValueError:
            continue
    return None


def merchant_key(description: str) -> str:
    words = re.sub(r"[^a-z]+", " ", description.lower()).split()
    words = [w for w in words if len(w) > 2 and w not in _STOP]
    return " ".join(words[:2])


def _cadence(gaps: list[int]) -> tuple[str, int, float] | None:
    median = statistics.median(gaps)
    best = min(CADENCES, key=lambda c: abs(c[2] - median))
    unit, every, expected, tol = best
    near = sum(1 for g in gaps if abs(g - expected) <= tol) / len(gaps)
    return (unit, every, near) if near >= GAP_AGREEMENT else None


def analyze(text: str) -> dict:
    sample = text[:4096]
    delimiter = max(",;\t", key=sample.count)
    rows = list(csv.reader(io.StringIO(text), delimiter=delimiter))
    rows = [r for r in rows if any(c.strip() for c in r)]
    if len(rows) < 2:
        return {"candidates": [], "rows_read": 0, "rows_skipped": 0, "date_format": None}

    header, body = rows[0], rows[1:]
    di, ni, ai = _find(header, _DATE_KEYS), _find(header, _DESC_KEYS), _find(header, _AMOUNT_KEYS)
    if di is None or ni is None or ai is None:
        raise ValueError("Could not find date, description and amount columns in the header row.")

    width = max(di, ni, ai) + 1
    body = [r for r in body if len(r) >= width]
    fmt = _pick_format([r[di].strip() for r in body if r[di].strip()][:200], day_first=delimiter == ";")
    if fmt is None:
        raise ValueError("Could not read the dates in this file.")

    parsed: list[tuple[date, str, float]] = []
    skipped = 0
    for r in body:
        try:
            day = datetime.strptime(r[di].strip(), fmt).date()
        except ValueError:
            skipped += 1
            continue
        amt = _amount(r[ai])
        if amt is None or amt == 0 or not merchant_key(r[ni]):
            skipped += 1
            continue
        parsed.append((day, r[ni].strip(), amt))

    # Charges are whichever sign is more common in the file.
    negatives = sum(1 for _, _, a in parsed if a < 0)
    spend_negative = negatives >= len(parsed) - negatives
    spend = [(d, desc, abs(a)) for d, desc, a in parsed if (a < 0) == spend_negative]

    groups: dict[str, list[tuple[date, str, float]]] = defaultdict(list)
    for item in spend:
        groups[merchant_key(item[1])].append(item)

    candidates = []
    for key, items in groups.items():
        items.sort()
        if len(items) < MIN_CHARGES_YEARLY:
            continue
        gaps = [(b[0] - a[0]).days for a, b in zip(items, items[1:], strict=False) if (b[0] - a[0]).days > 0]
        if not gaps:
            continue
        cad = _cadence(gaps)
        if cad is None:
            continue
        unit, every, near = cad
        if not (unit == "year" and every == 1) and len(items) < MIN_CHARGES:
            continue
        amounts = [a for _, _, a in items]
        median = statistics.median(amounts)
        steady = sum(1 for a in amounts if abs(a - median) <= 0.2 * median) / len(amounts)
        if steady < AMOUNT_AGREEMENT:
            continue
        candidates.append(
            {
                "name": key.title(),
                "price": round(items[-1][2], 2),
                "interval_every": every,
                "interval_unit": unit,
                "first_seen": items[0][0],
                "last_seen": items[-1][0],
                "charges": len(items),
                "confidence": "high" if near >= 0.9 and steady >= 0.9 and len(items) >= 4 else "medium",
                "sample": items[-1][1],
            }
        )
    candidates.sort(key=lambda c: -c["price"])
    return {
        "candidates": candidates,
        "rows_read": len(parsed),
        "rows_skipped": skipped,
        "date_format": fmt,
    }
