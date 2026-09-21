from datetime import date

from recurly import engine

TODAY = date(2026, 9, 20)
TH = engine.Thresholds()


def facts(**kw) -> engine.Facts:
    base = dict(
        id=1, name="Netflix", status="active", price=15.99, currency="USD", every=1, unit="month",
        started=date(2026, 1, 12), trial_ends=None, cancelled_on=None, reason="Stranger Things",
        intended_outcome="", intended_until=None, purpose_completed_on=None, last_used_at=None,
        value_rating=None, difficulty="easy", manage_url="", important_content=(), dependents=(),
        price_points=(engine.PricePoint(date(2026, 1, 12), 15.99),), decisions=(), notes=(),
        review_snoozed_until=None,
    )
    base.update(kw)
    return engine.Facts(**base)


def test_checkpoint_opens_inside_window_only():
    assert engine.checkpoint_state(facts(), TODAY, TH)["open"] is False  # renews in 22 days
    assert engine.checkpoint_state(facts(started=date(2026, 1, 25)), TODAY, TH)["open"] is True  # 5 days


def test_yearly_plans_get_a_longer_window():
    yearly = facts(unit="year", started=date(2025, 10, 8))  # renews in 18 days
    state = engine.checkpoint_state(yearly, TODAY, TH)
    assert state["window_days"] == 21 and state["open"] is True


def test_decision_resolves_only_its_own_renewal():
    f = facts(started=date(2026, 1, 25))
    keep = engine.DecisionFact(date(2026, 9, 19), "keep", "still watching", date(2026, 9, 25), None)
    assert engine.checkpoint_state(facts(started=date(2026, 1, 25), decisions=(keep,)), TODAY, TH)["open"] is False
    stale = engine.DecisionFact(date(2026, 8, 19), "keep", "", date(2026, 8, 25), None)
    assert engine.checkpoint_state(facts(started=date(2026, 1, 25), decisions=(stale,)), TODAY, TH)["open"] is True
    assert f.name == "Netflix"


def test_review_later_hides_until_review_date():
    later = engine.DecisionFact(date(2026, 9, 19), "review_later", "", date(2026, 9, 25), date(2026, 9, 22))
    f = facts(started=date(2026, 1, 25), decisions=(later,))
    assert engine.checkpoint_state(f, TODAY, TH)["open"] is False
    assert engine.checkpoint_state(f, date(2026, 9, 22), TH)["open"] is True


def test_trial_uses_its_own_window_and_converts():
    trial = facts(status="trial", started=date(2026, 9, 10), trial_ends=date(2026, 9, 23))
    state = engine.checkpoint_state(trial, TODAY, TH)
    assert state["kind"] == "trial_end" and state["window_days"] == 3 and state["open"] is True
    after = engine.effective_status(trial, date(2026, 9, 23))
    assert after == "active"


def test_paused_and_cancelled_have_no_next_charge():
    assert engine.next_charge(facts(status="paused"), TODAY) is None
    assert engine.next_charge(facts(status="cancelled"), TODAY) is None


def test_price_summary_and_paid_to_date():
    pts = (engine.PricePoint(date(2026, 1, 12), 10.0), engine.PricePoint(date(2026, 7, 1), 12.0))
    f = facts(price=12.0, price_points=pts)
    s = engine.price_summary(f)
    assert s["increase"] == 2.0 and s["increase_pct"] == 20.0 and s["changes"] == 1
    # Jan..Jun at 10 (6 charges), Jul..Sep at 12 (3 charges)
    assert engine.paid_to_date(f, TODAY) == 6 * 10 + 3 * 12


def test_paid_to_date_stops_at_cancellation_and_zero_during_trial():
    f = facts(status="cancelled", cancelled_on=date(2026, 3, 1))
    assert engine.paid_to_date(f, TODAY) == round(15.99 * 2, 2)
    trial = facts(status="trial", started=date(2026, 9, 10), trial_ends=date(2026, 9, 30))
    assert engine.paid_to_date(trial, TODAY) == 0.0


def test_checklist_covers_dependents_content_and_method():
    f = facts(
        dependents=(engine.DependentFact(7, "person", "sister", ""),),
        important_content=("Stranger Things",),
        difficulty="phone_call",
    )
    ids = [i["id"] for i in engine.cancellation_checklist(f)]
    assert ids == ["dependent-7", "content-0", "method"]
    assert engine.cancellation_checklist(facts()) == []


def test_simulation_states_facts_without_scoring():
    f = facts(
        intended_until=date(2026, 9, 1), last_used_at=date(2026, 6, 1),
        dependents=(engine.DependentFact(1, "person", "sister", ""),),
        price_points=(engine.PricePoint(date(2026, 1, 12), 12.0),),
    )
    sim = engine.simulate(f, TODAY, TH, lambda a, c: a, "USD")
    assert round(sim["saved"]["annual"], 2) == round(15.99 * 12, 2)
    bases = {x["basis"] for x in sim["case"]["toward_cancelling"]}
    assert {"intended_until", "last_used_at", "price_history"} <= bases
    assert sim["case"]["toward_keeping"][0]["basis"] == "dependents"
    assert "score" not in sim and "recommendation" not in sim
    assert sim["requires_checklist"] is True


def test_stale_needs_both_a_finished_purpose_and_quiet_usage():
    quiet = dict(last_used_at=date(2026, 6, 1))
    assert engine.stale_signals(facts(**quiet), TODAY, TH) is None  # no evidence purpose is done
    done = facts(intended_until=date(2026, 8, 1), **quiet)
    assert engine.stale_signals(done, TODAY, TH) is not None
    recent = facts(intended_until=date(2026, 8, 1), last_used_at=date(2026, 9, 10))
    assert engine.stale_signals(recent, TODAY, TH) is None
    snoozed = facts(intended_until=date(2026, 8, 1), review_snoozed_until=date(2026, 10, 1), **quiet)
    assert engine.stale_signals(snoozed, TODAY, TH) is None
    trial = facts(status="trial", trial_ends=date(2026, 9, 30), intended_until=date(2026, 8, 1), **quiet)
    assert engine.stale_signals(trial, TODAY, TH) is None


def test_quote_puts_the_full_stop_inside_and_never_doubles_it():
    assert engine._quote("Portfolio pages.") == "\u201cPortfolio pages.\u201d"
    assert engine._quote("Portfolio pages") == "\u201cPortfolio pages.\u201d"
    long = engine._quote("word " * 60)
    assert long.endswith("\u2026\u201d") and len(long) < 175
