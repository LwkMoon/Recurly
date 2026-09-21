import { daysBetween, fmtDate, fmtMoney } from '../lib/format'
import { useWidth } from '../lib/hooks'
import type { PriceHistory } from '../lib/types'

const H = 132
const PAD_X = 6
const PAD_TOP = 26
const PAD_BOTTOM = 26

/** A step chart: a price holds until the day it changes. The axis starts at zero so a rise looks as big as it is. */
export function PriceChart({ history, today }: { history: PriceHistory; today: string }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const pts = history.points
  if (pts.length === 0) return null

  const first = pts[0].on
  const span = Math.max(1, daysBetween(first, today))
  const max = Math.max(...pts.map((p) => p.price)) * 1.08
  const w = Math.max(width, 200)
  const x = (on: string) => PAD_X + (daysBetween(first, on) / span) * (w - PAD_X * 2)
  const y = (price: number) => PAD_TOP + (1 - price / max) * (H - PAD_TOP - PAD_BOTTOM)
  const base = H - PAD_BOTTOM

  let path = `M ${x(pts[0].on)} ${y(pts[0].price)}`
  for (let i = 1; i < pts.length; i++) {
    path += ` H ${x(pts[i].on)} V ${y(pts[i].price)}`
  }
  path += ` H ${x(today)}`
  const area = `${path} V ${base} H ${x(pts[0].on)} Z`
  const cur = history.currency

  return (
    <div className="pchart" ref={ref}>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={`Price history: ${pts.map((p) => `${fmtMoney(p.price, cur)} from ${fmtDate(p.on, { year: true })}`).join(', then ')}`}>
        <line x1={PAD_X} x2={w - PAD_X} y1={base} y2={base} className="pchart__base" />
        <path d={area} className="pchart__area" />
        <path d={path} className="pchart__line" />
        {pts.map((p, i) => {
          const px = x(p.on)
          const rose = i > 0 && p.price > pts[i - 1].price
          const anchor = px > w - 60 ? 'end' : px < 40 ? 'start' : 'middle'
          return (
            <g key={`${p.on}-${i}`}>
              <circle cx={px} cy={y(p.price)} r={3.5} className={rose ? 'pchart__dot is-rise' : 'pchart__dot'} />
              <text x={px} y={y(p.price) - 10} textAnchor={anchor} className="pchart__label num">
                {fmtMoney(p.price, cur)}
              </text>
            </g>
          )
        })}
        <text x={PAD_X} y={H - 6} className="pchart__axis">
          {fmtDate(first, { year: true })}
        </text>
        <text x={w - PAD_X} y={H - 6} textAnchor="end" className="pchart__axis">
          Today
        </text>
      </svg>
    </div>
  )
}
