import type { CSSProperties } from 'react'
import { daysBetween, fmtDate, fmtMoney, parseISO, plural } from '../lib/format'
import type { DecisionKind, TimelineEvent } from '../lib/types'
import { Icon, type IconName } from './Icon'

type Tone = 'accent' | 'alert' | 'plain' | 'quiet' | 'future'

interface Node {
  key: string
  on: string
  tone: Tone
  icon: IconName
  title: string
  body?: string
  quote?: string
  ticks?: string[]
}

const DECISION_TITLE: Record<DecisionKind, string> = {
  keep: 'Decided to keep it',
  cancel: 'Decided to cancel',
  pause: 'Decided to pause',
  review_later: 'Put the decision off',
}

const DECISION_ICON: Record<DecisionKind, IconName> = {
  keep: 'check',
  cancel: 'close',
  pause: 'pause',
  review_later: 'clock',
}

function gapLabel(days: number): string {
  if (days < 45) return plural(days, 'day')
  if (days < 365) return `${Math.round(days / 30)} months`
  const years = Math.round((days / 365) * 10) / 10
  return `${years} years`
}

function signupPrice(recorded: number | undefined, firstChange: TimelineEvent | undefined): number | undefined {
  return firstChange ? Number(firstChange.data.from) : recorded
}

/** Turns the raw event log into display nodes. Runs of usage collapse into one node. */
export function buildNodes(events: TimelineEvent[], currency: string): Node[] {
  const sorted = [...events].sort((a, b) => a.on.localeCompare(b.on) || a.id - b.id)
  const decided = new Set(sorted.filter((e) => e.kind === 'decision').map((e) => `${e.on}:${e.data.decision}`))
  // The price at signup is whatever the first recorded price change moved away from.
  const firstChange = sorted.find((e) => e.kind === 'price_change')
  const out: Node[] = []

  for (const e of sorted) {
    const d = e.data
    const key = `e-${e.id}`
    switch (e.kind) {
      case 'subscribed':
        out.push({
          key,
          on: e.on,
          tone: 'accent',
          icon: 'loop',
          title: 'Subscribed',
          body: signupPrice(d.price, firstChange) !== undefined ? `At ${fmtMoney(signupPrice(d.price, firstChange) as number, d.currency ?? currency)}` : undefined,
        })
        break
      case 'trial':
        out.push({
          key,
          on: e.on,
          tone: 'plain',
          icon: 'hourglass',
          title: 'Started on a free trial',
          body: d.ends_on ? `Ends ${fmtDate(d.ends_on, { year: true })}` : undefined,
        })
        break
      case 'price_change': {
        const from = Number(d.from)
        const to = Number(d.to)
        const up = to > from
        const pct = from ? Math.round(((to - from) / from) * 1000) / 10 : 0
        out.push({
          key,
          on: e.on,
          tone: up ? 'alert' : 'accent',
          icon: up ? 'up' : 'downtrend',
          title: `Price ${up ? 'rose' : 'fell'} from ${fmtMoney(from, d.currency ?? currency)} to ${fmtMoney(to, d.currency ?? currency)}`,
          body: `${up ? '+' : ''}${pct}%`,
        })
        break
      }
      case 'usage': {
        const last = out[out.length - 1]
        if (last && last.icon === 'use' && last.ticks && !d.note) {
          last.ticks.push(e.on)
          last.on = e.on
          break
        }
        out.push({
          key,
          on: e.on,
          tone: 'quiet',
          icon: 'use',
          title: 'Used it',
          quote: d.note || undefined,
          ticks: [e.on],
        })
        break
      }
      case 'note':
        out.push({ key, on: e.on, tone: 'plain', icon: 'note', title: 'Note', quote: d.text })
        break
      case 'decision': {
        const kind = (d.decision ?? 'keep') as DecisionKind
        out.push({
          key,
          on: e.on,
          tone: kind === 'keep' ? 'accent' : kind === 'cancel' ? 'alert' : 'plain',
          icon: DECISION_ICON[kind],
          title: DECISION_TITLE[kind],
          body: d.renewal_for ? `For the ${fmtDate(d.renewal_for)} charge` : d.review_on ? `Will look again ${fmtDate(d.review_on)}` : undefined,
          quote: d.reason || undefined,
        })
        break
      }
      case 'status': {
        const to = String(d.to)
        const from = String(d.from)
        if (to === 'cancelled' && decided.has(`${e.on}:cancel`)) break
        if (to === 'paused' && decided.has(`${e.on}:pause`)) break
        const title = to === 'cancelled' ? 'Cancelled' : to === 'paused' ? 'Paused' : from === 'paused' ? 'Resumed' : 'Status changed'
        out.push({
          key,
          on: e.on,
          tone: to === 'cancelled' ? 'alert' : 'plain',
          icon: to === 'cancelled' ? 'close' : to === 'paused' ? 'pause' : 'play',
          title,
          body: to === 'paused' && d.until ? `Until ${fmtDate(String(d.until), { year: true })}` : undefined,
        })
        break
      }
      case 'outcome':
        out.push({ key, on: e.on, tone: 'accent', icon: 'outcome', title: 'Purpose marked as done', quote: d.text || undefined })
        break
    }
  }
  return out
}

export function Timeline({
  events,
  currency,
  today,
  upcoming,
}: {
  events: TimelineEvent[]
  currency: string
  today: string
  upcoming?: { on: string; label: string; urgent: boolean } | null
}) {
  const nodes = buildNodes(events, currency).reverse()
  const items: (Node & { gap: number; gapDays: number })[] = []

  if (upcoming) {
    items.push({
      key: 'upcoming',
      on: upcoming.on,
      tone: upcoming.urgent ? 'alert' : 'future',
      icon: 'clock',
      title: upcoming.label,
      gap: 0,
      gapDays: 0,
    })
  }
  items.push(...nodes.map((n) => ({ ...n, gap: 0, gapDays: 0 })))

  // Space is proportional to time, on a soft curve, so a long silence looks long.
  for (let i = 0; i < items.length - 1; i++) {
    const days = Math.max(0, daysBetween(items[i + 1].on, items[i].on))
    items[i].gapDays = days
    items[i].gap = Math.min(120, 22 + Math.sqrt(days) * 5.5)
  }

  const currentYear = parseISO(today).getFullYear()

  if (items.length === 0) {
    return <p className="muted">Nothing has been recorded yet.</p>
  }

  return (
    <ol className="tl" aria-label="Timeline, newest first">
      {items.map((n, i) => {
        const d = parseISO(n.on)
        const showYear = d.getFullYear() !== currentYear
        const last = i === items.length - 1
        const style = { '--gap': `${n.gap}px` } as CSSProperties
        return (
          <li key={n.key} className={`tl__item tl__item--${n.tone} ${last ? 'is-last' : ''}`} style={style}>
            <time className="tl__date num" dateTime={n.on}>
              {d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
              {showYear && <span>{d.getFullYear()}</span>}
            </time>
            <span className={`tl__node ${n.icon === 'use' ? 'tl__node--small' : ''}`} aria-hidden="true">
              <Icon name={n.icon} size={n.icon === 'use' ? 12 : 15} />
            </span>
            <div className="tl__body">
              <p className="tl__title">{n.title}</p>
              {n.ticks && n.ticks.length > 1 && (
                <p className="tl__ticks" aria-label={`${n.ticks.length} times`}>
                  {n.ticks.slice(-28).map((t, j) => (
                    <i key={`${t}-${j}`} />
                  ))}
                  <span className="faint">
                    {plural(n.ticks.length, 'time')}, from {fmtDate(n.ticks[0])}
                  </span>
                </p>
              )}
              {n.body && <p className="tl__meta">{n.body}</p>}
              {n.quote && <blockquote className="tl__quote">{n.quote}</blockquote>}
            </div>
            {!last && n.gapDays >= 14 && <span className="tl__gap faint">{gapLabel(n.gapDays)}</span>}
          </li>
        )
      })}
    </ol>
  )
}
