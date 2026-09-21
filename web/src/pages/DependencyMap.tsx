import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { ErrorState, LinkButton, PageHeader, PageSkeleton, StateBlock } from '../components/ui'
import { DEP_LABEL, fmtMoney, plural } from '../lib/format'
import { useDocumentTitle, useWidth } from '../lib/hooks'
import { useDependencyMap } from '../lib/queries'
import type { DependencyMapData, MapNode } from '../lib/types'

const ROW = 58
const GAP = 12

function clip(text: string, max: number) {
  return text.length > max ? `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…` : text
}

function Graph({ data }: { data: DependencyMapData }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const nav = useNavigate()
  const [active, setActive] = useState<string | null>(null)

  const { left, right, edgesOf } = useMemo(() => {
    const subs = data.nodes.filter((n) => n.type === 'subscription')
    const deps = data.nodes.filter((n) => n.type === 'dependent')
    const linked = new Set(data.edges.map((e) => e.from))
    const left = subs.filter((n) => linked.has(n.id)).sort((a, b) => (b.monthly_display ?? 0) - (a.monthly_display ?? 0))
    const leftIndex = new Map(left.map((n, i) => [n.id, i]))
    const bary = (d: MapNode) => {
      const idx = data.edges.filter((e) => e.to === d.id).map((e) => leftIndex.get(e.from) ?? 0)
      return idx.reduce((a, b) => a + b, 0) / Math.max(1, idx.length)
    }
    const right = [...deps].sort((a, b) => bary(a) - bary(b) || a.label.localeCompare(b.label))
    const edgesOf = (id: string) => data.edges.filter((e) => e.from === id || e.to === id)
    return { left, right, edgesOf }
  }, [data])

  const w = Math.max(width, 300)
  const narrow = w < 520
  const colW = narrow ? Math.floor((w - 36) / 2) : Math.min(300, Math.floor((w - 64) / 2))
  const rows = Math.max(left.length, right.length)
  const H = rows * ROW + (rows - 1) * GAP
  const offL = (H - (left.length * ROW + (left.length - 1) * GAP)) / 2
  const offR = (H - (right.length * ROW + (right.length - 1) * GAP)) / 2
  const yL = new Map(left.map((n, i) => [n.id, offL + i * (ROW + GAP) + ROW / 2]))
  const yR = new Map(right.map((n, i) => [n.id, offR + i * (ROW + GAP) + ROW / 2]))
  const chars = narrow ? Math.floor((colW - 44) / 6.4) : Math.floor((colW - 56) / 7.4)
  const tx = narrow ? 34 : 46

  const lit = new Set<string>()
  if (active) {
    lit.add(active)
    for (const e of edgesOf(active)) {
      lit.add(e.from)
      lit.add(e.to)
    }
  }
  const dim = (id: string) => active !== null && !lit.has(id)

  return (
    <div className="graph" ref={ref}>
      <svg width={w} height={H + 4} viewBox={`0 0 ${w} ${H + 4}`} role="group" aria-label="Which subscriptions each person, project or file depends on">
        {data.edges.map((e, i) => {
          const y1 = yL.get(e.from)
          const y2 = yR.get(e.to)
          if (y1 === undefined || y2 === undefined) return null
          const x1 = colW
          const x2 = w - colW
          const mid = (x1 + x2) / 2
          const on = active !== null && (e.from === active || e.to === active)
          return <path key={i} d={`M ${x1} ${y1 + 2} C ${mid} ${y1 + 2}, ${mid} ${y2 + 2}, ${x2} ${y2 + 2}`} className={`graph__edge ${on ? 'is-on' : ''} ${active && !on ? 'is-dim' : ''}`} />
        })}

        {left.map((n) => {
          const y = (yL.get(n.id) ?? 0) - ROW / 2 + 2
          return (
            <g
              key={n.id}
              className={`graph__node graph__node--sub ${active === n.id ? 'is-active' : ''} ${dim(n.id) ? 'is-dim' : ''}`}
              transform={`translate(0 ${y})`}
              tabIndex={0}
              role="link"
              aria-label={`${n.label}, ${fmtMoney(n.monthly_display ?? 0, data.display_currency)} a month. Open.`}
              onMouseEnter={() => setActive(n.id)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(n.id)}
              onBlur={() => setActive(null)}
              onClick={() => nav(`/subscriptions/${n.subscription_id}`)}
              onKeyDown={(e) => e.key === 'Enter' && nav(`/subscriptions/${n.subscription_id}`)}
            >
              <rect width={colW} height={ROW} rx={8} />
              <text x={narrow ? 12 : 16} y={25} className="graph__name">{clip(n.label, chars + 3)}</text>
              <text x={narrow ? 12 : 16} y={43} className="graph__sub num">
                {fmtMoney(n.monthly_display ?? 0, data.display_currency)} a month
              </text>
            </g>
          )
        })}

        {right.map((n) => {
          const y = (yR.get(n.id) ?? 0) - ROW / 2 + 2
          const shared = (n.subscription_ids?.length ?? 0) > 1
          return (
            <g
              key={n.id}
              className={`graph__node graph__node--dep ${shared ? 'is-shared' : ''} ${active === n.id ? 'is-active' : ''} ${dim(n.id) ? 'is-dim' : ''}`}
              transform={`translate(${w - colW} ${y})`}
              tabIndex={0}
              role="img"
              aria-label={`${n.label}, ${DEP_LABEL[n.kind ?? 'other']}, depends on ${plural(n.subscription_ids?.length ?? 0, 'subscription')}`}
              onMouseEnter={() => setActive(n.id)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(n.id)}
              onBlur={() => setActive(null)}
            >
              <rect width={colW} height={ROW} rx={8} />
              <g transform={narrow ? 'translate(9 19)' : 'translate(14 17)'} className="graph__glyph">
                <Icon name={n.kind ?? 'other'} size={narrow ? 16 : 20} />
              </g>
              <text x={tx} y={25} className="graph__name">{clip(n.label, chars)}</text>
              <text x={tx} y={43} className="graph__sub">
                {DEP_LABEL[n.kind ?? 'other']}
                {shared ? `, shared by ${n.subscription_ids?.length}` : ''}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export default function DependencyMap() {
  useDocumentTitle('Dependencies')
  const { data, error, isLoading, refetch } = useDependencyMap()

  if (isLoading) return <PageSkeleton rows={4} />
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />

  const linked = new Set(data.edges.map((e) => e.from))
  const subs = data.nodes.filter((n) => n.type === 'subscription')
  const deps = data.nodes.filter((n) => n.type === 'dependent')
  const alone = subs.filter((n) => !linked.has(n.id))
  const shared = deps.filter((d) => (d.subscription_ids?.length ?? 0) > 1).length

  return (
    <div>
      <PageHeader
        title="Dependencies"
        lede={
          deps.length
            ? `${plural(deps.length, 'person, project or file', 'people, projects and files')} lean on ${plural(linked.size, 'subscription')}.${shared ? ` ${shared === 1 ? 'One is' : `${shared} are`} shared between subscriptions.` : ''}`
            : 'What would break, and for whom, if a subscription went away.'
        }
      />

      {deps.length === 0 ? (
        <StateBlock
          kind="map"
          title="Nothing is recorded as depending on anything"
          action={<LinkButton to="/subscriptions" icon="list">Open subscriptions</LinkButton>}
        >
          When you add or edit a subscription, list the people, projects and files that rely on it. They show up here as a map, and again before you cancel.
        </StateBlock>
      ) : (
        <>
          <p className="graph__hint faint">Hover or focus a node to trace its connections. Select a subscription to open it.</p>
          <Graph data={data} />
          <ul className="sr-only">
            {deps.map((d) => (
              <li key={d.id}>
                {d.label} depends on {d.subscription_ids?.map((id) => subs.find((s) => s.subscription_id === id)?.label).join(', ')}
              </li>
            ))}
          </ul>
        </>
      )}

      {alone.length > 0 && deps.length > 0 && (
        <section className="block alone">
          <div className="block__head">
            <h2>Nothing leans on these</h2>
          </div>
          <ul className="alone__list">
            {alone.map((n) => (
              <li key={n.id}>
                <Link to={`/subscriptions/${n.subscription_id}`} className="pill">
                  {n.label} <span className="faint num">{fmtMoney(n.monthly_display ?? 0, data.display_currency)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
