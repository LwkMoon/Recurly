import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Button, ErrorState, PageHeader, Skeleton, StateBlock } from '../components/ui'
import { fmtMoney, fmtMonth, isoWeekdayIndex, parseISO, toISO } from '../lib/format'
import { useDocumentTitle } from '../lib/hooks'
import { useCalendar } from '../lib/queries'
import type { CalendarEntry } from '../lib/types'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export default function Calendar() {
  useDocumentTitle('Calendar')
  const now = new Date()
  const [ym, setYm] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 })
  const { data, error, isLoading, isFetching, refetch } = useCalendar(ym.year, ym.month)

  const byDay = useMemo(() => {
    const m = new Map<string, CalendarEntry[]>()
    for (const e of data?.entries ?? []) m.set(e.on, [...(m.get(e.on) ?? []), e])
    return m
  }, [data])

  const move = (delta: number) =>
    setYm(({ year, month }) => {
      const d = new Date(year, month - 1 + delta, 1)
      return { year: d.getFullYear(), month: d.getMonth() + 1 }
    })

  const first = new Date(ym.year, ym.month - 1, 1)
  const lead = isoWeekdayIndex(first)
  const daysIn = new Date(ym.year, ym.month, 0).getDate()
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => i + 1)]
  while (cells.length % 7) cells.push(null)

  const cur = data?.display_currency ?? 'USD'
  const todayIso = data?.today
  const isThisMonth = todayIso ? parseISO(todayIso).getFullYear() === ym.year && parseISO(todayIso).getMonth() + 1 === ym.month : false
  const agenda = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b))

  return (
    <div>
      <PageHeader
        title="Calendar"
        lede={data ? <>Charges in {fmtMonth(ym.year, ym.month)}: <span className="num">{fmtMoney(data.total, cur)}</span>{data.trial_total > 0 && <> and <span className="num">{fmtMoney(data.trial_total, cur)}</span> if trials convert</>}.</> : undefined}
        actions={
          <div className="monthnav">
            <button type="button" className="iconbtn" aria-label="Previous month" onClick={() => move(-1)}>
              <Icon name="back" size={18} />
            </button>
            <span className="monthnav__label display">{fmtMonth(ym.year, ym.month)}</span>
            <button type="button" className="iconbtn" aria-label="Next month" onClick={() => move(1)}>
              <span className="flip">
                <Icon name="back" size={18} />
              </span>
            </button>
            {!isThisMonth && (
              <Button size="sm" variant="ghost" onClick={() => setYm({ year: now.getFullYear(), month: now.getMonth() + 1 })}>
                Today
              </Button>
            )}
          </div>
        }
      />

      {error && !data ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton h="34rem" r="var(--r-3)" />
      ) : (
        <>
          <div className={`cal ${isFetching ? 'is-fetching' : ''}`} role="grid" aria-label={fmtMonth(ym.year, ym.month)}>
            <div className="cal__head" role="row">
              {WEEKDAYS.map((w) => (
                <span key={w} role="columnheader">
                  {w}
                </span>
              ))}
            </div>
            <div className="cal__grid">
              {cells.map((day, i) => {
                if (day === null) return <div key={i} className="cal__cell cal__cell--blank" role="gridcell" />
                const iso = toISO(new Date(ym.year, ym.month - 1, day))
                const entries = byDay.get(iso) ?? []
                const isToday = iso === todayIso
                return (
                  <div key={i} role="gridcell" className={`cal__cell ${isToday ? 'is-today' : ''} ${entries.length ? 'has-entries' : ''}`}>
                    <span className="cal__day num">{day}</span>
                    {entries.map((e, j) => (
                      <Link key={j} to={`/subscriptions/${e.subscription_id}`} className={`cal__entry ${e.kind === 'trial_end' ? 'is-trial' : ''} ${e.past ? 'is-past' : ''}`} title={`${e.name}, ${fmtMoney(e.amount, e.currency)}`}>
                        <span className="cal__name">{e.name}</span>
                        <span className="cal__amt num">{fmtMoney(e.amount_display, cur, { whole: true })}</span>
                      </Link>
                    ))}
                  </div>
                )
              })}
            </div>
          </div>

          <div className="agenda">
            {agenda.length === 0 ? (
              <StateBlock kind="calendar" title="No charges this month">
                Nothing renews and no trial ends in {fmtMonth(ym.year, ym.month)}.
              </StateBlock>
            ) : (
              <ul className="rows">
                {agenda.flatMap(([iso, list]) =>
                  list.map((e, i) => {
                    const d = parseISO(iso)
                    return (
                      <li key={`${iso}-${i}`}>
                        <Link to={`/subscriptions/${e.subscription_id}`} className={`row ${e.past ? 'is-past' : ''}`}>
                          <span className={`row__date ${e.kind === 'trial_end' ? 'row__date--trial' : ''}`}>
                            <span className="row__day display num">{d.getDate()}</span>
                            <span className="row__mon">{d.toLocaleDateString(undefined, { month: 'short' })}</span>
                          </span>
                          <span className="row__main">
                            <span className="row__name">{e.name}</span>
                            <span className="row__sub faint">{e.kind === 'trial_end' ? 'Trial converts' : 'Renews'}</span>
                          </span>
                          <span className="row__amount num">{fmtMoney(e.amount_display, cur)}</span>
                        </Link>
                      </li>
                    )
                  }),
                )}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  )
}
