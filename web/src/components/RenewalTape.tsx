import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { daysBetween, fmtDate, fmtMoney } from '../lib/format'
import { useWidth } from '../lib/hooks'
import type { CheckpointEntry, TapeEntry } from '../lib/types'

const DAYS = 60
const H = 168
const BASE = 118
const PAD = 14

/** The next sixty days as a strip: one tick per charge, taller for larger amounts.
 *  Amber means a decision is waiting; a dashed tick is a trial about to convert. */
export function RenewalTape({
  entries,
  today,
  currency,
  checkpoints,
}: {
  entries: TapeEntry[]
  today: string
  currency: string
  checkpoints: CheckpointEntry[]
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const navigate = useNavigate()
  const [hover, setHover] = useState<number | null>(null)

  const waiting = useMemo(() => new Set(checkpoints.map((c) => `${c.subscription.id}:${c.brief.due_on}`)), [checkpoints])

  const layout = useMemo(() => {
    const inner = Math.max(1, width - PAD * 2)
    const narrow = width < 560
    const max = Math.max(1, ...entries.map((e) => e.amount_display))
    const perDay = new Map<number, number>()
    const ticks = entries.map((e, index) => {
      const day = Math.min(DAYS - 1, Math.max(0, daysBetween(today, e.on)))
      const slot = perDay.get(day) ?? 0
      perDay.set(day, slot + 1)
      const x = PAD + (day / (DAYS - 1)) * inner + slot * 7
      const h = 22 + Math.sqrt(e.amount_display / max) * 62
      const labelW = e.name.length * 6.4
      const flip = x + 8 + labelW > width - PAD
      const span: [number, number] = flip ? [x - 8 - labelW, x] : [x, x + 8 + labelW]
      return { e, index, x, h, day, flip, span, urgent: waiting.has(`${e.subscription_id}:${e.on}`) }
    })
    // Name the biggest few, skipping any that would sit on top of one already named.
    const named: number[] = []
    for (const t of [...ticks].sort((a, b) => b.e.amount_display - a.e.amount_display)) {
      if (named.length >= (narrow ? 2 : 5)) break
      const clear = named.every((i) => ticks[i].span[1] + 8 < t.span[0] || t.span[1] + 8 < ticks[i].span[0])
      if (clear) named.push(t.index)
    }
    return { ticks, named: new Set(named), inner }
  }, [entries, today, width, waiting])

  const step = width < 560 ? 14 : 7
  const weekMarks = Array.from({ length: Math.floor((DAYS - 1) / step) + 1 }, (_, i) => i * step)
  const active = hover !== null ? layout.ticks[hover] : null

  return (
    <div className="tape" ref={ref}>
      {width > 0 && (
        <svg
          width={width}
          height={H}
          role="img"
          aria-label={`${entries.length} charges in the next ${DAYS} days. The list below has the details.`}
        >
          <line x1={PAD} x2={width - PAD} y1={BASE} y2={BASE} className="tape__base" />
          {Array.from({ length: DAYS }, (_, d) => {
            const x = PAD + (d / (DAYS - 1)) * layout.inner
            return <line key={d} x1={x} x2={x} y1={BASE} y2={BASE + (d % 7 === 0 ? 8 : 3)} className="tape__tick" />
          })}
          {weekMarks.map((d) => {
            const x = PAD + (d / (DAYS - 1)) * layout.inner
            const iso = new Date(new Date(today + 'T00:00:00').getTime() + d * 86_400_000)
            const label = d === 0 ? 'Today' : iso.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
            return (
              <text key={d} x={Math.min(Math.max(x, PAD + 14), width - PAD - 20)} y={BASE + 26} className={`tape__label ${d === 0 ? 'is-today' : ''}`} textAnchor={d === 0 ? 'start' : 'middle'}>
                {label}
              </text>
            )
          })}
          <line x1={PAD} x2={PAD} y1={BASE - 92} y2={BASE + 8} className="tape__today" />

          {layout.ticks.map((t) => {
            const tone = t.e.kind === 'trial_end' ? 'trial' : t.urgent ? 'urgent' : 'plain'
            return (
              <g
                key={`${t.e.subscription_id}-${t.e.on}-${t.index}`}
                className={`tape__mark tape__mark--${tone} ${hover === t.index ? 'is-hover' : ''}`}
                onMouseEnter={() => setHover(t.index)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(t.index)}
                onBlur={() => setHover(null)}
                onClick={() => navigate(`/subscriptions/${t.e.subscription_id}`)}
                tabIndex={0}
                role="link"
                aria-label={`${t.e.name}, ${fmtDate(t.e.on)}, ${fmtMoney(t.e.amount_display, currency)}`}
                onKeyDown={(ev) => ev.key === 'Enter' && navigate(`/subscriptions/${t.e.subscription_id}`)}
              >
                <rect x={t.x - 9} y={BASE - t.h - 12} width={18} height={t.h + 12} fill="transparent" />
                <line x1={t.x} x2={t.x} y1={BASE} y2={BASE - t.h} />
                <circle cx={t.x} cy={BASE - t.h} r={3.5} />
                {layout.named.has(t.index) && (
                  <text x={t.flip ? t.x - 8 : t.x + 8} y={BASE - t.h - 6} textAnchor={t.flip ? 'end' : 'start'} className="tape__name">
                    {t.e.name}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      )}
      {active && (
        <div className="tape__tip" role="presentation">
          <strong>{active.e.name}</strong>
          <span>
            {fmtDate(active.e.on, { weekday: true })}
            <span className="num"> {fmtMoney(active.e.amount_display, currency)}</span>
          </span>
          <span className="tape__tipnote">
            {active.e.kind === 'trial_end' ? 'Trial converts' : active.urgent ? 'Decision waiting' : 'Renews'}
          </span>
        </div>
      )}
    </div>
  )
}
