import { Link } from 'react-router-dom'
import { CategoryBars } from '../components/CategoryBars'
import { CheckpointCard } from '../components/CheckpointCard'
import { Icon } from '../components/Icon'
import { RenewalTape } from '../components/RenewalTape'
import { useSubscriptionDrawer } from '../components/SubscriptionForm'
import { Button, CountUp, ErrorState, LinkButton, PageSkeleton, StateBlock } from '../components/ui'
import { fmtDate, fmtMoney, fmtMonth, inDays, parseISO, plural } from '../lib/format'
import { useDocumentTitle } from '../lib/hooks'
import { useOverview } from '../lib/queries'

export default function Overview() {
  useDocumentTitle('Overview')
  const { data, error, refetch, isLoading } = useOverview()
  const drawer = useSubscriptionDrawer()

  if (isLoading) return <PageSkeleton />
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />

  const { totals, categories, tape, checkpoints, trials, review, price_rises: rises, display_currency: cur } = data
  const today = parseISO(data.today)

  if (totals.all === 0) {
    return (
      <div className="firstrun">
        <StateBlock
          kind="ledger"
          title="No subscriptions yet"
          action={
            <>
              <Button variant="primary" icon="plus" onClick={() => drawer.openNew()}>
                Add subscription
              </Button>
              <LinkButton to="/passports" icon="upload">
                Import
              </LinkButton>
            </>
          }
        >
          Add the first one and write down why you took it. That sentence is what Recurly shows you before the next renewal.
        </StateBlock>
        <ol className="steps" aria-label="How it works">
          <li>
            <span className="steps__n display" aria-hidden="true">1</span>
            <h3>Say why</h3>
            <p>When you add a subscription, write what it is for and when you expect to be done with it.</p>
          </li>
          <li>
            <span className="steps__n display" aria-hidden="true">2</span>
            <h3>Get asked</h3>
            <p>A few days before each renewal, Recurly puts your own words next to your usage and the price.</p>
          </li>
          <li>
            <span className="steps__n display" aria-hidden="true">3</span>
            <h3>Decide</h3>
            <p>Keep it, pause it, or see what cancelling would save and who would notice.</p>
          </li>
        </ol>
      </div>
    )
  }

  const upcoming = tape.filter((t) => t.kind === 'renewal').slice(0, 7)
  const trialSentence =
    totals.trials > 0
      ? `${plural(totals.trials, 'trial')} would add ${fmtMoney(totals.trials_monthly, cur)} a month if ${totals.trials === 1 ? 'it converts' : 'they convert'}.`
      : null

  return (
    <div className="overview">
      <section className="hero" aria-labelledby="hero-figure">
        <div className="hero__figure">
          <p className="hero__lede">
            {fmtMonth(today.getFullYear(), today.getMonth() + 1)}. Every month, across {plural(totals.active, 'subscription')}:
          </p>
          <p className="hero__number" id="hero-figure">
            <CountUp value={totals.monthly} currency={cur} />
          </p>
          <p className="hero__sub">
            <span className="num">{fmtMoney(totals.yearly, cur)}</span> over a year.
            {trialSentence && <> {trialSentence}</>}
          </p>
        </div>
        <div className="hero__cats">
          <CategoryBars categories={categories} currency={cur} />
        </div>
      </section>

      <section className="block" aria-labelledby="tape-title">
        <div className="block__head">
          <h2 id="tape-title">The next sixty days</h2>
          <p className="faint">
            <span className="key key--urgent" /> decision waiting <span className="key key--trial" /> trial converts
          </p>
        </div>
        <RenewalTape entries={tape} today={data.today} currency={cur} checkpoints={checkpoints} />
      </section>

      {checkpoints.length > 0 && (
        <section className="block" aria-labelledby="wait-title">
          <div className="block__head">
            <h2 id="wait-title">Waiting on you</h2>
            <Link to="/decisions" className="linkish">
              All decisions
            </Link>
          </div>
          <div className="cp-grid">
            {checkpoints.slice(0, 3).map((c) => (
              <CheckpointCard key={c.subscription.id} entry={c} />
            ))}
          </div>
        </section>
      )}

      {review.due && (
        <section className="callout">
          <Icon name="loop" size={22} />
          <div>
            <h3>Why do you still have {review.count === 1 ? 'this one' : 'these'}?</h3>
            <p className="muted">
              {plural(review.count, 'subscription')} {review.count === 1 ? 'was' : 'were'} taken for something that looks finished, and {review.count === 1 ? 'is' : 'are'} barely used.
            </p>
          </div>
          <LinkButton to="/review">Review</LinkButton>
        </section>
      )}

      <div className="split">
        <section className="block" aria-labelledby="up-title">
          <div className="block__head">
            <h2 id="up-title">Coming up</h2>
            <Link to="/calendar" className="linkish">
              Calendar
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <p className="muted">No renewals in the next sixty days.</p>
          ) : (
            <ul className="rows">
              {upcoming.map((t, i) => {
                const d = parseISO(t.on)
                return (
                  <li key={`${t.subscription_id}-${t.on}-${i}`}>
                    <Link to={`/subscriptions/${t.subscription_id}`} className="row">
                      <span className="row__date">
                        <span className="row__day display num">{d.getDate()}</span>
                        <span className="row__mon">{d.toLocaleDateString(undefined, { month: 'short' })}</span>
                      </span>
                      <span className="row__main">
                        <span className="row__name">{t.name}</span>
                        <span className="row__sub faint">{inDays(Math.round((d.getTime() - today.getTime()) / 86_400_000))}</span>
                      </span>
                      <span className="row__amount num">{fmtMoney(t.amount_display, cur)}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <div className="stack">
          {trials.length > 0 && (
            <section className="block" aria-labelledby="trial-title">
              <div className="block__head">
                <h2 id="trial-title">On trial</h2>
              </div>
              <ul className="rows">
                {trials.map((s) => (
                  <li key={s.id}>
                    <Link to={`/subscriptions/${s.id}`} className="row row--trial">
                      <span className="row__date row__date--trial">
                        <span className="row__day display num">{s.days_until ?? 0}</span>
                        <span className="row__mon">{s.days_until === 1 ? 'day' : 'days'}</span>
                      </span>
                      <span className="row__main">
                        <span className="row__name">{s.name}</span>
                        <span className="row__sub faint">
                          Converts {fmtDate(s.trial_ends)} at {fmtMoney(s.price, s.currency)} {s.cycle_label}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {rises.length > 0 && (
            <section className="block" aria-labelledby="rise-title">
              <div className="block__head">
                <h2 id="rise-title">Price rises</h2>
              </div>
              <ul className="rows">
                {rises.map((s) => (
                  <li key={s.id}>
                    <Link to={`/subscriptions/${s.id}`} className="row">
                      <span className="row__icon">
                        <Icon name="up" size={18} />
                      </span>
                      <span className="row__main">
                        <span className="row__name">{s.name}</span>
                        <span className="row__sub faint num">
                          {fmtMoney(s.price_initial, s.currency)} to {fmtMoney(s.price, s.currency)}
                        </span>
                      </span>
                      <span className="row__amount num">+{s.price_increase_pct}%</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
