# Subscription Passport format (v1)

A passport is one subscription and everything recorded about it, as a single JSON object. Recurly exports and imports them; anything else can read or write the same shape.

- Machine-readable definition: [`schema/passport.v1.schema.json`](schema/passport.v1.schema.json) (JSON Schema, draft 2020-12). It is generated from the code (`cd server && python -m scripts.export_schema`), and CI fails if it drifts.
- Files are UTF-8 JSON. Dates are `YYYY-MM-DD`. Money is a plain number in the subscription's own currency.
- An export of everything is either a JSON array of passports or a zip with one file per subscription.

## Example

```json
{
  "passport_version": 1,
  "name": "Netflix",
  "price": 15.99,
  "currency": "USD",
  "billing_cycle": "monthly",
  "started": "2026-01-25",
  "status": "active",
  "category": "Streaming",
  "payment_method": "Visa ending 4417",
  "manage_url": "https://www.netflix.com/cancelplan",
  "purpose": "Stranger Things. Watching the last season with my sister.",
  "intended_outcome": "Until the final season is finished",
  "dependencies": [
    { "kind": "person", "label": "Sister", "note": "Watches on her own profile." }
  ],
  "important_content": ["Stranger Things watchlist"],
  "cancellation_difficulty": "easy",
  "value_rating": 4,
  "last_used": "2026-09-21",
  "price_history": [{ "date": "2026-05-24", "from": 13.99, "to": 15.99 }],
  "usage_log": ["2026-08-22", "2026-09-05", "2026-09-21"],
  "notes": [{ "date": "2026-08-26", "text": "Two episodes left. Saving them for when she visits." }],
  "decision_history": [
    { "date": "2026-08-25", "decision": "keep", "reason": "Final season not finished.", "renewal_for": "2026-08-25" }
  ]
}
```

## Fields

Only `name`, `price` and `started` are required. Everything else has a default.

| Field | Type | Default | Notes |
| --- | --- | --- | --- |
| `passport_version` | integer | `1` | Files with a higher version are rejected by older Recurly. |
| `name` | string, 1 to 80 | required | |
| `price` | number, 0 to 10,000,000 | required | The current price, per billing cycle. |
| `currency` | string | `"USD"` | ISO 4217 code. Recurly supports 24; others are rejected on import. |
| `billing_cycle` | string or object | `"monthly"` | See below. |
| `started` | date | required | When you subscribed. Billing dates are counted from here. |
| `trial_ends` | date or null | `null` | If set and in the future, the subscription is a trial that converts on this date. |
| `status` | `active`, `trial`, `paused`, `cancelled` | `"active"` | |
| `cancelled_on` | date or null | `null` | |
| `category` | string, up to 40 | `""` | Free text. |
| `payment_method` | string, up to 80 | `""` | Free text. Do not put card numbers here. |
| `manage_url` | string, up to 300 | `""` | Where to cancel. Must start with `http://` or `https://`. |
| `purpose` | string, up to 2000 | `""` | Why you subscribed. The heart of the format. |
| `intended_outcome` | string, up to 500 | `""` | What it was meant to achieve. |
| `intended_until` | date or null | `null` | When you expect to be done with it. |
| `purpose_completed` | date or null | `null` | When you marked the outcome as done. |
| `dependencies` | array | `[]` | See below. |
| `important_content` | array of strings | `[]` | Content that would be lost on cancelling. |
| `cancellation_difficulty` | `easy`, `annoying`, `phone_call` | `"easy"` | |
| `value_rating` | integer 1 to 5 or null | `null` | Your own rating of what it is worth to you. |
| `last_used` | date or null | `null` | If absent, the latest `usage_log` entry is used. |
| `price_history` | array | `[]` | Each `{ date, from, to }`. The price at signup is the first entry's `from`. |
| `usage_log` | array of dates | `[]` | One entry per logged use. |
| `notes` | array | `[]` | Each `{ date, text }`. |
| `decision_history` | array | `[]` | See below. |

### `billing_cycle`

Either a shorthand string, `daily`, `weekly`, `monthly`, `quarterly` or `yearly`, or an object for anything else:

```json
{ "every": 6, "unit": "week" }
```

`every` is 1 to 365 and `unit` is `day`, `week`, `month` or `year`. Month and year cycles are counted from `started`, so a subscription that began on the 31st renews on the last day of shorter months and returns to the 31st afterwards, without drifting.

### `dependencies`

Each: `{ "kind", "label", "note" }`. `kind` is `person`, `project`, `files`, `storage` or `other` (default `other`). `label` is required, 1 to 80 characters. `note` is up to 300.

### `decision_history`

Each: `{ "date", "decision", "reason", "renewal_for", "review_on" }`. `decision` is `keep`, `cancel`, `pause` or `review_later`. `renewal_for` is the charge date the decision was about, if any. `review_on` applies to `review_later`. `reason` is up to 2000 characters.

## Importing

Import takes one or more passports and a mode for ones that already exist on the receiving instance. A passport counts as already existing when a subscription has the same name (ignoring case) and the same `started` date.

| Mode | Behavior |
| --- | --- |
| `skip` | Leave the existing subscription alone. This is the default. |
| `replace` | Overwrite it with the file, including its history. |
| `copy` | Add the file as a new subscription regardless. |

Each passport is validated on its own. A bad one is reported with its position and name and does not stop the rest.

## Versioning

- Adding an optional field is not a version change. Readers should ignore fields they do not know.
- Renaming a field, removing one, or changing what a value means is a new `passport_version` and a new schema file (`passport.v2.schema.json`). Recurly will keep reading v1.
