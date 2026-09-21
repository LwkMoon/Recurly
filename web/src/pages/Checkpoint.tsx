import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Icon, type IconName } from '../components/Icon'
import { Button, ErrorState, LinkButton, PageHeader, PageSkeleton, StateBlock, TextArea, TextField, useToast } from '../components/ui'
import { ApiError } from '../lib/api'
import { addDays, agoDays, DIFFICULTY_LABEL, fmtDate, fmtMoney, inDays, plural, todayISO } from '../lib/format'
import { useDocumentTitle } from '../lib/hooks'
import { useCheckpoint, useDecide } from '../lib/queries'

type Choice = 'keep' | 'pause' | 'later'

const LATER: { label: string; days: number }[] = [
  { label: 'Tomorrow', days: 1 },
  { label: 'In 3 days', days: 3 },
  { label: 'In a week', days: 7 },
]

export default function Checkpoint() {
  const id = Number(useParams().id)
  const nav = useNavigate()
  const toast = useToast()
  const { data, error, isLoading, refetch } = useCheckpoint(id)
  const decide = useDecide(id)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [reason, setReason] = useState('')
  const [pauseUntil, setPauseUntil] = useState('')
  const [laterDays, setLaterDays] = useState(1)

  useDocumentTitle(data ? `Decide: ${data.subscription.name}` : 'Decision')

  if (isLoading) return <PageSkeleton rows={4} />
  if (error instanceof ApiError && error.status === 404)
    return (
      <StateBlock kind="clear" title="No charge to decide on" action={<LinkButton to={`/subscriptions/${id}`}>Open the subscription</LinkButton>}>
        This subscription has no upcoming charge. It may be paused, cancelled or already past its trial.
      </StateBlock>
    )
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />

  const { subscription: s, brief: b } = data
  const cur = s.currency
  const trial = b.kind === 'trial_end'
  const today = todayISO()
  const settled = !b.open

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!choice) return
    try {
      if (choice === 'keep') {
        await decide.mutateAsync({ decision: 'keep', reason: reason.trim(), renewal_for: b.due_on })
        toast(trial ? 'Kept. The trial will convert.' : 'Kept. Recurly will ask again at the next renewal.')
      } else if (choice === 'pause') {
        await decide.mutateAsync({ decision: 'pause', reason: reason.trim(), renewal_for: b.due_on, paused_until: pauseUntil || null })
        toast(`${s.name} is paused.`)
      } else {
        await decide.mutateAsync({ decision: 'review_later', reason: reason.trim(), renewal_for: b.due_on, review_on: addDays(today, laterDays) })
        toast(`Recurly will bring this back ${laterDays === 1 ? 'tomorrow' : `in ${plural(laterDays, 'day')}`}.`)
      }
      nav('/decisions')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'That did not save.', 'error')
    }
  }

  const options: { value: Choice | 'cancel'; icon: IconName; title: string; text: string }[] = [
    { value: 'keep', icon: 'check', title: trial ? 'Let it convert' : 'Keep it', text: 'You still want it. Say why in a line.' },
    { value: 'later', icon: 'clock', title: 'Decide later', text: 'Bring it back before the charge.' },
    { value: 'pause', icon: 'pause', title: 'Pause it', text: 'Stop the charges and keep the record.' },
    { value: 'cancel', icon: 'close', title: trial ? 'Cancel before it converts' : 'Cancel it', text: 'See what you would save and lose first.' },
  ]

  const priceNote =
    b.price.changes === 0
      ? 'The price has not changed.'
      : `${fmtMoney(b.price.initial, cur)} when you joined, ${fmtMoney(b.price.current, cur)} now (${b.price.increase_pct > 0 ? '+' : ''}${b.price.increase_pct}%).`

  return (
    <div className="decide">
      <PageHeader
        back={{ to: '/decisions', label: 'Decisions' }}
        title={
          <>
            {s.name} {trial ? 'converts' : 'renews'} {inDays(b.days_until)}
          </>
        }
        lede={
          <>
            <span className="num">{fmtMoney(s.price, cur)}</span> on {fmtDate(b.due_on, { weekday: true, year: true })}. Read this, then decide.
          </>
        }
      />

      {settled && (
        <div className="banner">
          <Icon name="check" size={18} />
          <p>
            {b.resolved === 'review_later' && b.hidden_until
              ? `You put this off. It comes back ${fmtDate(b.hidden_until, { year: true })}.`
              : `Already decided for this charge: ${b.resolved === 'keep' ? 'kept' : b.resolved === 'pause' ? 'paused' : 'cancelled'}.`}
          </p>
          <Link to={`/subscriptions/${s.id}`} className="linkish">
            Open record
          </Link>
        </div>
      )}

      <div className="decide__grid">
        <section className="evidence" aria-label="What you know">
          <div className="evidence__block">
            <p className="eyebrow">What you told yourself</p>
            {b.reason ? <blockquote className="box__quote">{b.reason}</blockquote> : <p className="box__quote box__quote--none">No reason was written down.</p>}
            {b.intended_outcome && (
              <p className="muted">
                It was meant to: {b.intended_outcome}
                {b.purpose_completed_on ? <> You marked that done on {fmtDate(b.purpose_completed_on, { year: true })}.</> : b.intended_until ? <> Until {fmtDate(b.intended_until, { year: true })}.</> : null}
              </p>
            )}
          </div>

          <div className="evidence__block">
            <p className="eyebrow">What happened since</p>
            <dl className="facts">
              <div>
                <dt>Usage</dt>
                <dd>{b.never_used ? 'No use has been logged.' : `Last used ${agoDays(b.days_since_use)}.`}</dd>
              </div>
              <div>
                <dt>Time held</dt>
                <dd>
                  {plural(b.days_subscribed, 'day')}, about <span className="num">{fmtMoney(b.paid_to_date, cur)}</span> paid.
                </dd>
              </div>
              <div>
                <dt>Price</dt>
                <dd className={b.price.increase_pct >= 10 ? 'warn' : ''}>{priceNote}</dd>
              </div>
              {b.last_note && (
                <div>
                  <dt>Your last note</dt>
                  <dd>
                    “{b.last_note.text}” <span className="faint">{fmtDate(b.last_note.on, { year: true })}</span>
                  </dd>
                </div>
              )}
              {b.last_decision && (
                <div>
                  <dt>Last decision</dt>
                  <dd>
                    {b.last_decision.decision === 'keep' ? 'Kept' : b.last_decision.decision === 'pause' ? 'Paused' : b.last_decision.decision === 'cancel' ? 'Cancelled' : 'Put off'} on {fmtDate(b.last_decision.on, { year: true })}
                    {b.last_decision.reason && <>: “{b.last_decision.reason}”</>}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          <div className="evidence__block">
            <p className="eyebrow">If you stop</p>
            <dl className="facts">
              <div>
                <dt>Leans on it</dt>
                <dd>{b.dependents.length ? b.dependents.map((d) => d.label).join(', ') : 'Nothing recorded.'}</dd>
              </div>
              <div>
                <dt>To cancel</dt>
                <dd>{DIFFICULTY_LABEL[b.difficulty]}.</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="choose" aria-label="Your decision">
          <div className="options" role="radiogroup" aria-label="Decision">
            {options.map((o) =>
              o.value === 'cancel' ? (
                <Link key={o.value} to={`/subscriptions/${s.id}/simulate`} className="option option--cancel">
                  <Icon name={o.icon} size={20} />
                  <span>
                    <strong>{o.title}</strong>
                    <small>{o.text}</small>
                  </span>
                </Link>
              ) : (
                <button key={o.value} type="button" role="radio" aria-checked={choice === o.value} className={`option ${choice === o.value ? 'is-on' : ''}`} onClick={() => setChoice(o.value as Choice)}>
                  <Icon name={o.icon} size={20} />
                  <span>
                    <strong>{o.title}</strong>
                    <small>{o.text}</small>
                  </span>
                </button>
              ),
            )}
          </div>

          {choice && (
            <form className="choose__form" onSubmit={submit}>
              {choice === 'later' && (
                <div className="field">
                  <span className="field__label">Bring it back</span>
                  <div className="chips-row">
                    {LATER.filter((l) => b.days_until > l.days).map((l) => (
                      <button key={l.days} type="button" className={`pill ${laterDays === l.days ? 'is-on' : ''}`} onClick={() => setLaterDays(l.days)}>
                        {l.label}
                      </button>
                    ))}
                  </div>
                  {b.days_until <= 1 && <p className="field__hint">The charge is very close. Deciding later may mean deciding after it.</p>}
                </div>
              )}
              {choice === 'pause' && <TextField label="Pause until" optional type="date" min={addDays(today, 1)} value={pauseUntil} onChange={(e) => setPauseUntil(e.target.value)} hint="Leave it empty to pause with no end date." />}
              <TextArea
                label={choice === 'keep' ? 'Why keep it' : choice === 'pause' ? 'Why pause' : 'Why not now'}
                optional
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={choice === 'keep' ? 'The last season is not finished.' : ''}
                hint="Recurly shows this back to you at the next checkpoint."
                maxLength={500}
              />
              <Button variant="primary" type="submit" loading={decide.isPending}>
                {choice === 'keep' ? (trial ? 'Let it convert' : 'Keep it') : choice === 'pause' ? 'Pause it' : 'Decide later'}
              </Button>
            </form>
          )}
        </section>
      </div>
    </div>
  )
}
