import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Button, CountUp, DepChip, DifficultyMark, ErrorState, LinkButton, PageHeader, PageSkeleton, StateBlock, TextArea, useToast } from '../components/ui'
import { fmtDate, fmtMoney, plural } from '../lib/format'
import { useDocumentTitle } from '../lib/hooks'
import { useCancel, useSimulation } from '../lib/queries'
import type { CaseFact } from '../lib/types'

const BASIS: Record<string, string> = {
  intended_until: 'From your intended end date',
  purpose_completed_on: 'From your record of the outcome',
  last_used_at: 'From your usage log',
  price_history: 'From the price history',
  value_rating: 'From your own rating',
  dependents: 'From what you listed as depending on it',
  important_content: 'From the content you marked',
}

function FactList({ title, facts, empty, tone }: { title: string; facts: CaseFact[]; empty: string; tone: 'cancel' | 'keep' }) {
  return (
    <section className={`case case--${tone}`}>
      <h3>{title}</h3>
      {facts.length === 0 ? (
        <p className="muted small">{empty}</p>
      ) : (
        <ul>
          {facts.map((f, i) => (
            <li key={i}>
              <p>{f.text}</p>
              <span className="faint">{BASIS[f.basis] ?? f.basis}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default function Simulate() {
  const id = Number(useParams().id)
  const nav = useNavigate()
  const toast = useToast()
  const { data, error, isLoading, refetch } = useSimulation(id)
  const cancel = useCancel(id)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [reason, setReason] = useState('')
  const [failure, setFailure] = useState<string | null>(null)

  useDocumentTitle(data ? `Cancel ${data.subscription.name}?` : 'Simulate cancelling')

  if (isLoading) return <PageSkeleton rows={5} />
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />

  const { subscription: s, simulation: sim } = data
  const back = { to: `/subscriptions/${s.id}`, label: s.name }

  if (sim.status === 'cancelled') {
    return (
      <StateBlock kind="clear" title="Already cancelled" action={<LinkButton to={back.to}>Open the record</LinkButton>}>
        {s.name} was cancelled {s.cancelled_on ? fmtDate(s.cancelled_on, { year: true }) : 'earlier'}.
      </StateBlock>
    )
  }

  const saved = sim.saved
  const allTicked = sim.checklist.every((c) => ticked.has(c.id))
  const cross = saved.native_currency !== saved.display_currency

  const toggle = (key: string) =>
    setTicked((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  async function confirm() {
    setFailure(null)
    try {
      await cancel.mutateAsync({ acknowledged: [...ticked], reason: reason.trim() })
      toast(`${s.name} is marked cancelled. Now cancel it with the provider too.`)
      nav(back.to)
    } catch (e) {
      setFailure(e instanceof Error ? e.message : 'That did not go through.')
    }
  }

  return (
    <div className="sim">
      <PageHeader back={back} title={<>If you cancelled {s.name}</>} lede="Nothing changes until you confirm at the bottom." />

      <section className="sim__hero" aria-label="What you would keep">
        <p className="eyebrow">You would keep</p>
        <p className="sim__figure">
          <CountUp value={saved.annual} currency={saved.display_currency} />
          <span className="sim__per"> a year</span>
        </p>
        <p className="muted">
          <span className="num">{fmtMoney(saved.monthly, saved.display_currency)}</span> a month
          {cross && <>, which is <span className="num">{fmtMoney(saved.native_monthly, saved.native_currency)}</span> in {saved.native_currency}</>}.
          {sim.first_charge_avoided_on && <> The charge on {fmtDate(sim.first_charge_avoided_on, { year: true })} would not happen.</>}
          {sim.access_until && <> You would keep access until {fmtDate(sim.access_until, { year: true })}.</>}
        </p>
        {sim.paid_to_date > 0 && (
          <p className="faint">
            So far you have paid about <span className="num">{fmtMoney(sim.paid_to_date, saved.native_currency)}</span>.
          </p>
        )}
      </section>

      <section className="sim__lose" aria-label="What you would lose">
        <h2>What you would lose or disturb</h2>
        {sim.dependents.length === 0 && sim.lost_content.length === 0 ? (
          <p className="muted">Nothing is recorded as depending on this, and no content is marked as at risk.</p>
        ) : (
          <div className="lose">
            {sim.dependents.length > 0 && (
              <div>
                <h3 className="subhead">Leans on it</h3>
                <ul className="lose__list">
                  {sim.dependents.map((d) => (
                    <li key={d.id}>
                      <DepChip kind={d.kind} label={d.label} />
                      {d.note && <span className="muted small">{d.note}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {sim.lost_content.length > 0 && (
              <div>
                <h3 className="subhead">Would be lost</h3>
                <ul className="tags tags--static">
                  {sim.lost_content.map((c) => (
                    <li key={c} className="tag">
                      {c}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="sim__case" aria-label="The case both ways">
        <h2>The case, both ways</h2>
        <p className="muted">{sim.case.summary} Recurly lists the facts and does not weigh them for you.</p>
        <div className="case-grid">
          <FactList title="Points toward cancelling" tone="cancel" facts={sim.case.toward_cancelling} empty="Nothing on record argues for it." />
          <FactList title="Points toward keeping" tone="keep" facts={sim.case.toward_keeping} empty="Nothing on record argues against it." />
        </div>
      </section>

      {(sim.reasons.original || sim.reasons.intended_outcome || sim.reasons.current) && (
        <section className="sim__why" aria-label="Your own words">
          <h2>In your words</h2>
          {sim.reasons.original && (
            <div>
              <p className="eyebrow">When you subscribed</p>
              <blockquote className="box__quote box__quote--sm">{sim.reasons.original}</blockquote>
            </div>
          )}
          {sim.reasons.current && (
            <div>
              <p className="eyebrow">
                {sim.reasons.current.source === 'decision' ? 'When you last decided' : 'Your latest note'}, {fmtDate(sim.reasons.current.on, { year: true })}
              </p>
              <blockquote className="box__quote box__quote--sm">{sim.reasons.current.text}</blockquote>
            </div>
          )}
        </section>
      )}

      <section className="sim__confirm" aria-label="Cancel">
        <h2>{sim.requires_checklist ? 'Before you cancel' : 'Cancel it'}</h2>
        <p>
          <DifficultyMark value={sim.difficulty} />
        </p>
        {sim.checklist.length > 0 && (
          <ul className="checklist">
            {sim.checklist.map((c) => (
              <li key={c.id}>
                <label className="check">
                  <input type="checkbox" checked={ticked.has(c.id)} onChange={() => toggle(c.id)} />
                  <span>
                    <strong>{c.label}</strong>
                    {c.detail && <small>{c.detail}</small>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <TextArea label="Why you are cancelling" optional rows={2} value={reason} onChange={(e) => setReason(e.target.value)} hint="Kept in the timeline. Useful if you come back to it." maxLength={500} />
        {failure && (
          <p className="sform__error" role="alert">
            {failure}
          </p>
        )}
        <div className="sim__actions">
          <Button variant="danger" icon="close" loading={cancel.isPending} disabled={!allTicked} onClick={confirm}>
            Mark {s.name} as cancelled
          </Button>
          <LinkButton to={back.to} variant="ghost">
            Keep it for now
          </LinkButton>
        </div>
        <p className="faint small">
          <Icon name="alert" size={14} /> Recurly cannot cancel with the provider for you.
          {s.manage_url && (
            <>
              {' '}
              <a className="linkish" href={s.manage_url} target="_blank" rel="noopener noreferrer">
                Open the cancellation page
              </a>
              .
            </>
          )}
          {!allTicked && sim.checklist.length > 0 && <> Tick all {plural(sim.checklist.length, 'item')} to continue.</>}
        </p>
      </section>
    </div>
  )
}
