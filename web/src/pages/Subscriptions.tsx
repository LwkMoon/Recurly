import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useSubscriptionDrawer } from '../components/SubscriptionForm'
import { Button, Chip, ErrorState, LinkButton, PageHeader, PageSkeleton, Segmented, StateBlock, StatusMark } from '../components/ui'
import { fmtDate, fmtMoney, inDays, plural } from '../lib/format'
import { useDocumentTitle } from '../lib/hooks'
import { useCheckpoints, useSubscriptions } from '../lib/queries'
import type { Status, Subscription } from '../lib/types'

type Filter = 'all' | Status
type Sort = 'next' | 'cost' | 'name' | 'quiet'

function nextLine(s: Subscription): string {
  if (s.effective_status === 'cancelled') return s.cancelled_on ? `Cancelled ${fmtDate(s.cancelled_on, { year: true })}` : 'Cancelled'
  if (s.effective_status === 'paused') return s.paused_until ? `Paused until ${fmtDate(s.paused_until, { year: true })}` : 'Paused'
  if (!s.next_renewal) return ''
  return `${s.next_kind === 'trial_end' ? 'Trial converts' : 'Renews'} ${inDays(s.days_until)}`
}

export default function Subscriptions() {
  useDocumentTitle('Subscriptions')
  const subs = useSubscriptions()
  const cps = useCheckpoints()
  const drawer = useSubscriptionDrawer()
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('next')
  const [q, setQ] = useState('')

  const waiting = useMemo(() => new Set((cps.data?.checkpoints ?? []).map((c) => c.subscription.id)), [cps.data])

  const all = useMemo(() => subs.data?.subscriptions ?? [], [subs.data])
  const counts = useMemo(() => {
    const c = { all: all.length, active: 0, trial: 0, paused: 0, cancelled: 0 }
    for (const s of all) c[s.effective_status]++
    return c
  }, [all])

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = all.filter((s) => (filter === 'all' || s.effective_status === filter) && (!needle || `${s.name} ${s.category} ${s.reason}`.toLowerCase().includes(needle)))
    const dead = (s: Subscription) => (s.effective_status === 'cancelled' ? 1 : 0)
    return list.sort((a, b) => {
      if (dead(a) !== dead(b)) return dead(a) - dead(b)
      if (sort === 'cost') return b.monthly_display - a.monthly_display
      if (sort === 'name') return a.name.localeCompare(b.name)
      if (sort === 'quiet') return (b.days_since_use ?? 9999) - (a.days_since_use ?? 9999)
      return (a.days_until ?? 99999) - (b.days_until ?? 99999)
    })
  }, [all, filter, sort, q])

  if (subs.isLoading) return <PageSkeleton />
  if (subs.error || !subs.data) return <ErrorState error={subs.error} onRetry={() => subs.refetch()} />

  const cur = subs.data.display_currency

  return (
    <div>
      <PageHeader
        title="Subscriptions"
        lede={all.length ? `${plural(counts.active + counts.trial, 'live subscription')}, ${plural(counts.paused, 'paused')}, ${plural(counts.cancelled, 'cancelled')}.` : undefined}
        actions={
          <Button variant="primary" icon="plus" onClick={() => drawer.openNew()}>
            Add subscription
          </Button>
        }
      />

      {all.length === 0 ? (
        <StateBlock
          kind="ledger"
          title="Nothing here yet"
          action={
            <>
              <Button variant="primary" icon="plus" onClick={() => drawer.openNew()}>
                Add the first one
              </Button>
              <LinkButton to="/passports" icon="upload">
                Import passports
              </LinkButton>
            </>
          }
        >
          Start with the one you would least like to look at. Write down why you have it.
        </StateBlock>
      ) : (
        <>
          <div className="toolbar">
            <Segmented
              label="Filter by status"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: `All ${counts.all}` },
                { value: 'active', label: `Active ${counts.active}` },
                { value: 'trial', label: `Trial ${counts.trial}` },
                { value: 'paused', label: `Paused ${counts.paused}` },
                { value: 'cancelled', label: `Cancelled ${counts.cancelled}` },
              ]}
            />
            <div className="toolbar__right">
              <label className="searchbox">
                <Icon name="search" size={16} />
                <span className="sr-only">Search subscriptions</span>
                <input type="search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
              <label className="sortbox">
                <span className="faint">Sort</span>
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by">
                  <option value="next">Next charge</option>
                  <option value="cost">Cost, highest first</option>
                  <option value="name">Name</option>
                  <option value="quiet">Longest unused</option>
                </select>
              </label>
            </div>
          </div>

          {rows.length === 0 ? (
            <StateBlock kind="clear" title="No matches" action={<Button onClick={() => { setQ(''); setFilter('all') }}>Clear filters</Button>}>
              Nothing fits that search and filter.
            </StateBlock>
          ) : (
            <ul className="slist">
              {rows.map((s) => {
                const dead = s.effective_status === 'cancelled'
                return (
                  <li key={s.id}>
                    <Link to={`/subscriptions/${s.id}`} className={`srow ${dead ? 'is-dead' : ''}`}>
                      <div className="srow__main">
                        <div className="srow__title">
                          <span className="srow__name">{s.name}</span>
                          <StatusMark status={s.effective_status} />
                          {waiting.has(s.id) && <Chip tone="alert" icon="checkpoint">Decision due</Chip>}
                        </div>
                        {s.reason ? <p className="srow__why">{s.reason}</p> : <p className="srow__why srow__why--none">No reason written down</p>}
                      </div>
                      <div className="srow__next faint">
                        {nextLine(s)}
                        {s.days_since_use !== null && !dead && <span>Used {s.days_since_use === 0 ? 'today' : `${s.days_since_use}d ago`}</span>}
                      </div>
                      <div className="srow__cost">
                        <span className="num srow__price">{fmtMoney(s.price, s.currency)}</span>
                        <span className="faint">{s.cycle_label}</span>
                        {s.currency !== cur && !dead && <span className="faint num">{fmtMoney(s.monthly_display, cur)} a month</span>}
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
