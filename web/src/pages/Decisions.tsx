import { CheckpointCard } from '../components/CheckpointCard'
import { ErrorState, LinkButton, PageHeader, PageSkeleton, StateBlock } from '../components/ui'
import { plural } from '../lib/format'
import { useDocumentTitle } from '../lib/hooks'
import { useCheckpoints, useSettings } from '../lib/queries'

export default function Decisions() {
  useDocumentTitle('Decisions')
  const { data, error, isLoading, refetch } = useCheckpoints()
  const settings = useSettings()

  if (isLoading) return <PageSkeleton rows={3} />
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />

  const list = data.checkpoints
  const days = settings.data?.checkpoint_days

  return (
    <div>
      <PageHeader
        title="Decisions"
        lede={
          list.length
            ? `${plural(list.length, 'renewal')} coming up. Each one shows what you wrote when you subscribed.`
            : days
              ? `A decision opens ${plural(days, 'day')} before each renewal.`
              : undefined
        }
      />
      {list.length === 0 ? (
        <StateBlock kind="clear" title="Nothing is waiting on you" action={<LinkButton to="/calendar" icon="calendar">See the calendar</LinkButton>}>
          When a renewal gets close, it shows up here with your reason, your usage and what the price has done.
        </StateBlock>
      ) : (
        <div className="cp-grid cp-grid--page">
          {list.map((c) => (
            <CheckpointCard key={c.subscription.id} entry={c} />
          ))}
        </div>
      )}
    </div>
  )
}
