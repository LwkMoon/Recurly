import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, ErrorState, LinkButton, PageHeader, PageSkeleton, StateBlock, TextArea, useToast } from '../components/ui'
import { fmtDate, fmtMoney, plural } from '../lib/format'
import { useDocumentTitle } from '../lib/hooks'
import { useCompleteReview, useDecide, useReview } from '../lib/queries'
import type { ReviewItem } from '../lib/types'

function Card({ item, currency }: { item: ReviewItem; currency: string }) {
  const s = item.subscription
  const toast = useToast()
  const decide = useDecide(s.id)
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')

  async function keep() {
    try {
      await decide.mutateAsync({ decision: 'keep', reason: reason.trim() })
      toast(`Kept ${s.name}. It will not come up here for a while.`)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'That did not save.', 'error')
    }
  }

  return (
    <li className="rcard">
      <div className="rcard__top">
        <h3>
          <Link to={`/subscriptions/${s.id}`}>{s.name}</Link>
        </h3>
        <span className="num rcard__cost">{fmtMoney(s.monthly_display, currency)} <span className="faint">a month</span></span>
      </div>
      {s.reason && <blockquote className="rcard__reason">{s.reason}</blockquote>}
      <ul className="rcard__signals">
        <li>{item.signals.purpose.text}</li>
        <li>{item.signals.usage.text}</li>
      </ul>
      {open ? (
        <div className="rcard__keep">
          <TextArea label="Why keep it" optional rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Still use it every Sunday." maxLength={500} autoFocus />
          <div className="rcard__actions">
            <Button variant="primary" loading={decide.isPending} onClick={keep}>
              Keep it
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Back
            </Button>
          </div>
        </div>
      ) : (
        <div className="rcard__actions">
          <Button onClick={() => setOpen(true)} icon="check">
            I still want it
          </Button>
          <LinkButton to={`/subscriptions/${s.id}/simulate`} icon="decision">
            Look at cancelling
          </LinkButton>
        </div>
      )}
    </li>
  )
}

export default function Review() {
  useDocumentTitle('Still here?')
  const toast = useToast()
  const { data, error, isLoading, refetch } = useReview()
  const complete = useCompleteReview()

  if (isLoading) return <PageSkeleton rows={3} />
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />

  async function finish() {
    try {
      await complete.mutateAsync()
      toast('Review recorded.')
    } catch (e) {
      toast(e instanceof Error ? e.message : 'That did not save.', 'error')
    }
  }

  return (
    <div>
      <PageHeader
        title="Why do you still have these?"
        lede={
          data.items.length
            ? `${plural(data.items.length, 'subscription')} ${data.items.length === 1 ? 'was' : 'were'} taken for something that looks finished, and ${data.items.length === 1 ? 'has' : 'have'} gone quiet. Together: ${fmtMoney(data.monthly_total, data.display_currency)} a month.`
            : undefined
        }
        actions={
          data.items.length > 0 ? (
            <Button loading={complete.isPending} onClick={finish}>
              Done for now
            </Button>
          ) : undefined
        }
      />

      {data.items.length === 0 ? (
        <StateBlock kind="clear" title="Nothing looks left over">
          {data.last_review_on ? `You last went through this on ${fmtDate(data.last_review_on, { year: true })}. ` : ''}
          A subscription shows up here only when its purpose looks finished and you have stopped using it.
        </StateBlock>
      ) : (
        <>
          <p className="faint small rule">{data.rule}</p>
          <ul className="rlist">
            {data.items.map((it) => (
              <Card key={it.subscription.id} item={it} currency={data.display_currency} />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
