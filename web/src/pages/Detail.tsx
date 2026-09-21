import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { PriceChart } from '../components/PriceChart'
import { useSubscriptionDrawer } from '../components/SubscriptionForm'
import { Timeline } from '../components/Timeline'
import {
  Button,
  Chip,
  ConfirmDialog,
  DepGlyph,
  DifficultyMark,
  ErrorState,
  LinkButton,
  Overlay,
  PageHeader,
  PageSkeleton,
  RatingDots,
  Segmented,
  StateBlock,
  StatusMark,
  TextArea,
  TextField,
  useToast,
} from '../components/ui'
import { ApiError } from '../lib/api'
import { agoDays, DEP_LABEL, fmtDate, fmtMoney, inDays, todayISO } from '../lib/format'
import { useDocumentTitle } from '../lib/hooks'
import {
  useAddNote,
  useCheckpoints,
  useDeleteSubscription,
  useLogUse,
  useMarkOutcome,
  useResume,
  useSubscription,
} from '../lib/queries'

function Composer({ id, today }: { id: number; today: string }) {
  const toast = useToast()
  const log = useLogUse(id)
  const note = useAddNote(id)
  const [mode, setMode] = useState<'use' | 'note'>('use')
  const [text, setText] = useState('')
  const [on, setOn] = useState(today)
  const busy = log.isPending || note.isPending

  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      if (mode === 'use') {
        await log.mutateAsync({ on, note: text.trim() || undefined })
        toast('Use logged.')
      } else {
        if (!text.trim()) return
        await note.mutateAsync({ text: text.trim() })
        toast('Note added.')
      }
      setText('')
      setOn(today)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'That did not save.', 'error')
    }
  }

  return (
    <form className="composer" onSubmit={submit}>
      <Segmented
        size="sm"
        label="Entry type"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'use', label: 'I used it', icon: 'use' },
          { value: 'note', label: 'Note', icon: 'note' },
        ]}
      />
      <div className="composer__row">
        <TextField
          label={mode === 'use' ? 'What for' : 'Note'}
          optional={mode === 'use'}
          placeholder={mode === 'use' ? 'Watched an episode' : 'Something to remember at the next renewal'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
        />
        {mode === 'use' && <TextField label="Date" type="date" value={on} max={today} onChange={(e) => setOn(e.target.value || today)} />}
        <Button variant="primary" type="submit" loading={busy} disabled={mode === 'note' && !text.trim()}>
          Add
        </Button>
      </div>
    </form>
  )
}

export default function Detail() {
  const id = Number(useParams().id)
  const nav = useNavigate()
  const toast = useToast()
  const drawer = useSubscriptionDrawer()
  const { data, error, isLoading, refetch } = useSubscription(id)
  const cps = useCheckpoints()
  const resume = useResume(id)
  const outcome = useMarkOutcome(id)
  const del = useDeleteSubscription()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [outcomeOpen, setOutcomeOpen] = useState(false)
  const [outcomeText, setOutcomeText] = useState('')

  useDocumentTitle(data?.subscription.name ?? 'Subscription')

  if (isLoading) return <PageSkeleton rows={6} />
  if (error instanceof ApiError && error.status === 404)
    return (
      <StateBlock kind="map" title="This subscription is gone" action={<LinkButton to="/subscriptions">All subscriptions</LinkButton>}>
        It may have been deleted, or the link is wrong.
      </StateBlock>
    )
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />

  const { subscription: s, timeline, price_history: history } = data
  const today = todayISO()
  const status = s.effective_status
  const cancelled = status === 'cancelled'
  const waiting = cps.data?.checkpoints.some((c) => c.subscription.id === s.id) ?? false
  const purposeDone = !!s.purpose_completed_on
  const datePassed = !!s.intended_until && s.intended_until < today

  const upcoming =
    s.next_renewal && !cancelled && status !== 'paused'
      ? { on: s.next_renewal, label: `${s.next_kind === 'trial_end' ? 'Trial converts' : 'Renews'} ${inDays(s.days_until)}`, urgent: waiting }
      : null

  async function doResume() {
    try {
      await resume.mutateAsync()
      toast(`${s.name} is active again.`)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not resume.', 'error')
    }
  }

  async function doOutcome(e: FormEvent) {
    e.preventDefault()
    try {
      await outcome.mutateAsync({ text: outcomeText.trim() || undefined })
      setOutcomeOpen(false)
      setOutcomeText('')
      toast('Marked as done.')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'That did not save.', 'error')
    }
  }

  async function doDelete() {
    try {
      await del.mutateAsync(s.id)
      toast(`${s.name} deleted.`)
      nav('/subscriptions')
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not delete.', 'error')
      setConfirmDelete(false)
    }
  }

  return (
    <div className="detail">
      <PageHeader
        back={{ to: '/subscriptions', label: 'Subscriptions' }}
        title={
          <>
            {s.name} <StatusMark status={status} />
          </>
        }
        lede={
          <>
            <span className="num">{fmtMoney(s.price, s.currency)}</span> {s.cycle_label}
            {s.category && <> · {s.category}</>}
            {s.payment_method && <> · {s.payment_method}</>}
          </>
        }
        actions={
          <>
            {waiting && (
              <LinkButton to={`/subscriptions/${s.id}/checkpoint`} variant="primary" icon="checkpoint">
                Decide
              </LinkButton>
            )}
            {!cancelled && (
              <LinkButton to={`/subscriptions/${s.id}/simulate`} icon="decision">
                Simulate cancelling
              </LinkButton>
            )}
            <Button icon="edit" onClick={() => drawer.openEdit(s)}>
              Edit
            </Button>
          </>
        }
      />

      {cancelled && (
        <div className="banner">
          <Icon name="close" size={18} />
          <p>
            Cancelled {s.cancelled_on ? fmtDate(s.cancelled_on, { year: true }) : ''}. The record stays here so you can see what it was for.
          </p>
        </div>
      )}
      {status === 'paused' && (
        <div className="banner">
          <Icon name="pause" size={18} />
          <p>{s.paused_until ? `Paused until ${fmtDate(s.paused_until, { year: true })}.` : 'Paused with no end date.'} It is not counted in your monthly total.</p>
          <Button size="sm" loading={resume.isPending} onClick={doResume}>
            Resume
          </Button>
        </div>
      )}

      <section className="box" aria-label="Why you have this">
        <div className="box__why">
          <p className="eyebrow">Why you have it</p>
          {s.reason ? (
            <blockquote className="box__quote">{s.reason}</blockquote>
          ) : (
            <div className="box__none">
              <p className="box__quote box__quote--none">You never wrote down why.</p>
              <Button size="sm" icon="edit" onClick={() => drawer.openEdit(s)}>
                Write it now
              </Button>
            </div>
          )}
        </div>
        <dl className="box__facts">
          <div>
            <dt>It was meant to</dt>
            <dd>{s.intended_outcome || <span className="faint">Not written down</span>}</dd>
          </div>
          <div>
            <dt>Purpose</dt>
            <dd>
              {purposeDone ? (
                <span className="ok">Done, {fmtDate(s.purpose_completed_on, { year: true })}</span>
              ) : s.intended_until ? (
                <span className={datePassed ? 'warn' : ''}>
                  {datePassed ? 'Date passed' : 'Until'} {fmtDate(s.intended_until, { year: true })}
                </span>
              ) : (
                <span className="faint">Open-ended</span>
              )}
              {!purposeDone && !cancelled && (
                <button type="button" className="linkish" onClick={() => setOutcomeOpen(true)}>
                  Mark as done
                </button>
              )}
            </dd>
          </div>
          <div>
            <dt>Last used</dt>
            <dd>{s.last_used_at ? <>{agoDays(s.days_since_use)}</> : <span className="faint">Never logged</span>}</dd>
          </div>
          <div>
            <dt>Worth to you</dt>
            <dd>{s.value_rating ? <RatingDots value={s.value_rating} /> : <span className="faint">Not rated</span>}</dd>
          </div>
        </dl>
      </section>

      <div className="detail__grid">
        <section className="block" aria-labelledby="tl-title">
          <div className="block__head">
            <h2 id="tl-title">Timeline</h2>
          </div>
          {!cancelled && <Composer id={s.id} today={today} />}
          <Timeline events={timeline} currency={s.currency} today={today} upcoming={upcoming} />
        </section>

        <div className="stack">
          <section className="block" aria-labelledby="price-title">
            <div className="block__head">
              <h2 id="price-title">Price</h2>
              {s.price_increase_pct > 0 && <Chip tone="alert" icon="up">+{s.price_increase_pct}% since joining</Chip>}
            </div>
            <PriceChart history={history} today={today} />
            {history.changes.length === 0 ? (
              <p className="muted small">The price has not changed since you started.</p>
            ) : (
              <ul className="plain small">
                {[...history.changes].reverse().map((c) => (
                  <li key={c.on} className="num">
                    {fmtDate(c.on, { year: true })}: {fmtMoney(c.from, history.currency)} to {fmtMoney(c.to, history.currency)} ({c.pct > 0 ? '+' : ''}{c.pct}%)
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="block" aria-labelledby="dep-title">
            <div className="block__head">
              <h2 id="dep-title">Leans on this</h2>
            </div>
            {s.dependents.length === 0 ? (
              <p className="muted small">Nobody and nothing is recorded as depending on it.</p>
            ) : (
              <ul className="deps">
                {s.dependents.map((d) => (
                  <li key={d.id}>
                    <span className="deps__glyph">
                      <DepGlyph kind={d.kind} size={17} />
                    </span>
                    <span>
                      <strong>{d.label}</strong> <span className="faint">{DEP_LABEL[d.kind]}</span>
                      {d.note && <span className="deps__note muted">{d.note}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {s.important_content.length > 0 && (
              <>
                <h3 className="subhead">Would be lost</h3>
                <ul className="tags tags--static">
                  {s.important_content.map((c) => (
                    <li key={c} className="tag">
                      {c}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section className="block" aria-labelledby="exit-title">
            <div className="block__head">
              <h2 id="exit-title">Getting out</h2>
            </div>
            <p>
              <DifficultyMark value={s.cancellation_difficulty} />
            </p>
            {s.manage_url && (
              <a className="linkish small" href={s.manage_url} target="_blank" rel="noopener noreferrer">
                Open the cancellation page
              </a>
            )}
          </section>
        </div>
      </div>

      <div className="detail__foot">
        <Button variant="ghost" size="sm" icon="trash" onClick={() => setConfirmDelete(true)}>
          Delete this record
        </Button>
      </div>

      <Overlay
        open={outcomeOpen}
        onClose={() => setOutcomeOpen(false)}
        title="Mark the purpose as done"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOutcomeOpen(false)}>
              Not yet
            </Button>
            <Button variant="primary" type="submit" form="outcome-form" loading={outcome.isPending}>
              Mark as done
            </Button>
          </>
        }
      >
        <form id="outcome-form" onSubmit={doOutcome} className="stack">
          <p className="muted">This is the record that lets Recurly ask, later, why you still have it.</p>
          <TextArea label="What came of it" optional rows={3} value={outcomeText} onChange={(e) => setOutcomeText(e.target.value)} placeholder="Finished the last season." maxLength={500} />
        </form>
      </Overlay>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${s.name}?`}
        body="This removes the subscription and its whole timeline from this instance. Export a passport first if you want a copy. To stop paying, cancel it instead."
        confirmLabel="Delete record"
        busy={del.isPending}
        onClose={() => setConfirmDelete(false)}
        onConfirm={doDelete}
      />
    </div>
  )
}
