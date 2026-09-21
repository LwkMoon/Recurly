import { Link } from 'react-router-dom'
import { agoDays, fmtDate, fmtMoney, inDays } from '../lib/format'
import type { CheckpointEntry } from '../lib/types'
import { Icon } from './Icon'

export function CheckpointCard({ entry }: { entry: CheckpointEntry }) {
  const { subscription: s, brief: b } = entry
  const verb = b.kind === 'trial_end' ? 'Trial converts' : 'Renews'
  const urgent = b.days_until <= 1
  return (
    <Link to={`/subscriptions/${s.id}/checkpoint`} className={`cp ${b.kind === 'trial_end' ? 'cp--trial' : ''}`}>
      <div className="cp__top">
        <h3 className="cp__name">{s.name}</h3>
        <span className="cp__amount num">{fmtMoney(s.price, s.currency)}</span>
      </div>
      <p className={`cp__due ${urgent ? 'is-urgent' : ''}`}>
        <Icon name={b.kind === 'trial_end' ? 'hourglass' : 'clock'} size={15} />
        {verb} {inDays(b.days_until)}, {fmtDate(b.due_on, { weekday: true })}
      </p>
      {s.reason ? <blockquote className="cp__reason">{s.reason}</blockquote> : <p className="cp__reason cp__reason--none">No reason was written down.</p>}
      <ul className="cp__facts">
        <li>{b.never_used ? 'No use logged' : `Used ${agoDays(b.days_since_use)}`}</li>
        {b.price.increase_pct > 0 && <li>Up {b.price.increase_pct}% since joining</li>}
      </ul>
      <span className="cp__cta">Decide</span>
    </Link>
  )
}
