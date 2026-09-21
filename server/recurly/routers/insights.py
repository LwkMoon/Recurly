from __future__ import annotations

import calendar
import re
from collections import defaultdict
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import billing, engine
from ..db import get_db
from ..deps import current_user, get_today
from ..models import Subscription, User
from ..serialize import Ctx, build_facts, serialize_subscription

router = APIRouter(prefix="/api", tags=["insights"])


def _load(db: Session, user: User) -> list[Subscription]:
    return list(db.scalars(select(Subscription).where(Subscription.user_id == user.id).order_by(Subscription.name)))


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "x"


@router.get("/overview")
def overview(user: User = Depends(current_user), db: Session = Depends(get_db), today: date = Depends(get_today)) -> dict:
    ctx = Ctx.for_user(user, today)
    subs = _load(db, user)
    rows: list[tuple[Subscription, engine.Facts, dict]] = []
    for sub in subs:
        facts = build_facts(sub)
        rows.append((sub, facts, serialize_subscription(sub, ctx, facts)))

    counted = [r for r in rows if r[2]["counted"]]
    trials = [r for r in rows if r[2]["effective_status"] == "trial"]
    monthly = sum(r[2]["monthly_display"] for r in counted)
    trial_monthly = sum(r[2]["monthly_display"] for r in trials)

    by_cat: dict[str, dict] = defaultdict(lambda: {"monthly": 0.0, "count": 0})
    for _, _, s in counted:
        name = s["category"] or "Uncategorised"
        by_cat[name]["monthly"] += s["monthly_display"]
        by_cat[name]["count"] += 1
    categories = [
        {"name": n, "monthly": round(v["monthly"], 2), "count": v["count"], "share": (v["monthly"] / monthly if monthly else 0)}
        for n, v in sorted(by_cat.items(), key=lambda kv: -kv[1]["monthly"])
    ]

    horizon = today + timedelta(days=59)
    tape = []
    for sub, facts, s in rows:
        if s["effective_status"] in ("paused", "cancelled"):
            continue
        anchor = engine.billing_anchor(facts)
        for d in billing.occurrences_between(anchor, sub.interval_every, sub.interval_unit, max(today, anchor), horizon):
            is_trial_end = bool(facts.trial_ends and d == facts.trial_ends)
            amount = engine.price_on(facts, d)
            tape.append(
                {
                    "on": d,
                    "subscription_id": sub.id,
                    "name": sub.name,
                    "kind": "trial_end" if is_trial_end else "renewal",
                    "amount": amount,
                    "currency": sub.currency,
                    "amount_display": round(ctx.to_display(amount, sub.currency), 2),
                }
            )
    tape.sort(key=lambda t: (t["on"], t["name"]))

    checkpoints = []
    for _sub, facts, s in rows:
        brief = engine.brief(facts, today, ctx.th)
        if brief and brief["open"]:
            checkpoints.append({"subscription": s, "brief": brief})
    checkpoints.sort(key=lambda c: c["brief"]["due_on"])

    stale = [s for _, facts, s in rows if engine.stale_signals(facts, today, ctx.th)]
    review_due = bool(stale) and (
        user.last_review_on is None or (today - user.last_review_on).days >= user.review_every_days
    )

    rises = sorted((r[2] for r in rows if r[2]["price_increase_pct"] > 0 and r[2]["effective_status"] in ("active", "trial")), key=lambda s: -s["price_increase_pct"])[:4]

    return {
        "today": today,
        "display_currency": ctx.display,
        "totals": {
            "monthly": round(monthly, 2),
            "yearly": round(monthly * 12, 2),
            "trials_monthly": round(trial_monthly, 2),
            "active": len(counted),
            "trials": len(trials),
            "paused": sum(1 for r in rows if r[2]["effective_status"] == "paused"),
            "cancelled": sum(1 for r in rows if r[2]["effective_status"] == "cancelled"),
            "all": len(rows),
        },
        "categories": categories,
        "tape": tape,
        "trials": sorted([r[2] for r in trials], key=lambda s: s["days_until"] if s["days_until"] is not None else 999),
        "checkpoints": checkpoints,
        "review": {"count": len(stale), "due": review_due, "last_review_on": user.last_review_on},
        "price_rises": rises,
    }


@router.get("/calendar")
def month_calendar(
    year: int,
    month: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
) -> dict:
    if not (1900 <= year <= 2200 and 1 <= month <= 12):
        raise HTTPException(422, "That month is out of range.")
    ctx = Ctx.for_user(user, today)
    start = date(year, month, 1)
    end = date(year, month, calendar.monthrange(year, month)[1])
    entries = []
    for sub in _load(db, user):
        f = build_facts(sub)
        if f.status == "paused":
            continue
        anchor = engine.billing_anchor(f)
        cap = min(end, f.cancelled_on) if f.cancelled_on else end
        if cap < start or cap < anchor:
            continue
        for d in billing.occurrences_between(anchor, sub.interval_every, sub.interval_unit, start, cap):
            amount = engine.price_on(f, d)
            entries.append(
                {
                    "on": d,
                    "subscription_id": sub.id,
                    "name": sub.name,
                    "kind": "trial_end" if (f.trial_ends and d == f.trial_ends and d >= today) else "renewal",
                    "past": d < today,
                    "amount": amount,
                    "currency": sub.currency,
                    "amount_display": round(ctx.to_display(amount, sub.currency), 2),
                }
            )
    entries.sort(key=lambda e: (e["on"], e["name"]))
    return {
        "today": today,
        "year": year,
        "month": month,
        "display_currency": ctx.display,
        "entries": entries,
        "total": round(sum(e["amount_display"] for e in entries if e["kind"] == "renewal"), 2),
        "trial_total": round(sum(e["amount_display"] for e in entries if e["kind"] == "trial_end"), 2),
    }


@router.get("/checkpoints")
def checkpoints(user: User = Depends(current_user), db: Session = Depends(get_db), today: date = Depends(get_today)) -> dict:
    ctx = Ctx.for_user(user, today)
    out = []
    for sub in _load(db, user):
        f = build_facts(sub)
        brief = engine.brief(f, today, ctx.th)
        if brief and brief["open"]:
            out.append({"subscription": serialize_subscription(sub, ctx, f), "brief": brief})
    out.sort(key=lambda c: c["brief"]["due_on"])
    return {"today": today, "display_currency": ctx.display, "checkpoints": out}


@router.get("/review")
def review(user: User = Depends(current_user), db: Session = Depends(get_db), today: date = Depends(get_today)) -> dict:
    ctx = Ctx.for_user(user, today)
    items = []
    for sub in _load(db, user):
        f = build_facts(sub)
        signals = engine.stale_signals(f, today, ctx.th)
        if signals:
            items.append({"subscription": serialize_subscription(sub, ctx, f), "signals": signals})
    items.sort(key=lambda i: -i["signals"]["usage"]["days_idle"])
    due = bool(items) and (user.last_review_on is None or (today - user.last_review_on).days >= user.review_every_days)
    return {
        "today": today,
        "display_currency": ctx.display,
        "items": items,
        "due": due,
        "last_review_on": user.last_review_on,
        "rule": f"Purpose complete, and idle for at least {ctx.th.stale_days} days.",
        "monthly_total": round(sum(i["subscription"]["monthly_display"] for i in items), 2),
    }


@router.post("/review/complete")
def review_complete(user: User = Depends(current_user), db: Session = Depends(get_db), today: date = Depends(get_today)) -> dict:
    user.last_review_on = today
    db.commit()
    return {"last_review_on": today}


@router.get("/dependency-map")
def dependency_map(user: User = Depends(current_user), db: Session = Depends(get_db), today: date = Depends(get_today)) -> dict:
    ctx = Ctx.for_user(user, today)
    nodes: list[dict] = []
    edges: list[dict] = []
    dependents: dict[str, dict] = {}
    for sub in _load(db, user):
        s = serialize_subscription(sub, ctx)
        if s["effective_status"] == "cancelled":
            continue
        sid = f"s-{sub.id}"
        nodes.append(
            {
                "id": sid,
                "type": "subscription",
                "subscription_id": sub.id,
                "label": sub.name,
                "status": s["effective_status"],
                "monthly_display": s["monthly_display"],
                "next_renewal": s["next_renewal"],
            }
        )
        for d in sub.dependents:
            did = f"d-{d.kind}-{_slug(d.label)}"
            if did not in dependents:
                dependents[did] = {"id": did, "type": "dependent", "kind": d.kind, "label": d.label, "subscription_ids": []}
            dependents[did]["subscription_ids"].append(sub.id)
            edges.append({"from": sid, "to": did})
    nodes.extend(dependents.values())
    return {"display_currency": ctx.display, "nodes": nodes, "edges": edges}
