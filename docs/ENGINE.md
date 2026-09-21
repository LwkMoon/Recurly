# How Recurly decides when to speak up

The decision engine is `server/recurly/engine.py`. It is a set of pure functions: they take a plain snapshot of one subscription (its price history, usage, notes, decisions and dependents) plus today's date, and return what to show. They never read the database or the clock, which is why every rule below has a test.

There are no scores, no machine learning and no recommendations. Where Recurly has an opinion it is one of these rules, and the screen says which.

## Thresholds

Four settings are yours to change under Settings. The rest are constants in the engine.

| Name | Default | Where |
| --- | --- | --- |
| Renewal decision opens | 7 days before | Settings |
| Trial decision opens | 3 days before conversion | Settings |
| Counts as unused after | 45 days without a logged use | Settings |
| Review is offered every | 30 days | Settings |
| Yearly-ish plans open early | at least 21 days before | `LONG_CYCLE_WINDOW_DAYS`. Applies to any cycle of six months or more. |
| Staying quiet after "keep" in a review | 90 days | `KEEP_SNOOZE_DAYS` |
| A new subscription is not "unused" before | 30 days | `NEVER_USED_GRACE_DAYS` |
| A price rise worth listing | 10% or more since joining | `PRICE_RISE_NOTABLE_PCT` |
| "Recently used" | within 14 days | `RECENT_USE_DAYS` |
| Low and high value ratings | 2 or below, 4 or above | `LOW_VALUE_RATING`, `HIGH_VALUE_RATING` |

## Decisions before a charge

A decision is **open** for a subscription when all three hold:

1. The next charge is inside the window. For a trial that is the trial window, for a plan of six months or longer it is at least 21 days, otherwise the renewal window.
2. No keep, pause or cancel has been recorded for that particular charge date. Keeping Netflix for the 24th does not silence the 24th of next month.
3. Any "decide later" postponement has run out.

A trial whose end date has passed counts as active from then on, and its next charge is the first renewal.

The decision screen shows your original reason, whether the purpose is finished, when you last used it, how long you have held it and roughly what you have paid, what the price has done, your last note, your last decision and its reason, what depends on it, and how hard it is to cancel. Paid-to-date is an estimate: it ignores pauses and discounts.

## Simulate cancelling

Shows, for one subscription:

- **What you would keep**: the per-month and per-year cost in your display currency, and the native amount if it differs. For a trial, that the conversion never happens. Otherwise the charge that would not happen and the date access usually runs to (the end of the period already paid).
- **What would be lost**: the dependents and the content you listed.
- **The case, both ways.** Each line names the fact it came from.

Points toward cancelling:

- the intended end date has passed
- you marked the outcome as done
- it has been unused for at least the unused threshold, or was never logged in the 30 days or more since you started (not for trials)
- the price is up 10% or more since you joined
- you rated its value 2 or lower

Points toward keeping:

- something depends on it
- you marked content as tied to it
- it was used in the last 14 days
- you rated its value 4 or higher
- the intended end date has not arrived and the outcome is not marked done

Neither list is added up. Recurly does not tell you which side wins.

## The cancellation checklist

Marking a subscription cancelled requires every checklist item to be acknowledged, and the server refuses the request (409, with the missing items) if one is not. Items:

- one per dependent, worded by kind (tell a person, copy files, move storage, check a project)
- one per piece of important content ("Keep a copy of ...")
- for phone-call cancellations, a reminder to set time aside and ask for confirmation
- for annoying cancellations, a reminder to expect retention offers and save the confirmation

Recurly cannot cancel with the provider. It records that you did and keeps the record.

## "Why do you still have this?"

A subscription is offered for review only when **all** of these hold:

1. It is active. Trials, paused and cancelled subscriptions are left out.
2. Its purpose looks complete: the intended end date has passed, **or** you marked the outcome as done.
3. It has been quiet for at least the unused threshold (counted from the start date if no use was ever logged).
4. It has not been kept in the last 90 days.

Without an end date or a "done" mark there is no evidence the purpose is over, so the subscription stays out. That is deliberate: a subscription with no stated end is not treated as stale just because it is old.

Answering "I still want it" records a keep with your reason and stays quiet for 90 days. "Done for now" on the review page records that you looked, and the next review is offered after the review interval.

## Changing a rule

Change the code, change this file, and add a test in `server/tests/test_engine.py`. A rule that cannot be described here in a sentence or two is probably too clever.
