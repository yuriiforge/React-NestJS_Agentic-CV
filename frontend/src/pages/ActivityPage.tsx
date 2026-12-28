import { Link, useSearchParams } from 'react-router'
import { useAuditEvents, usePositions } from '../api/hooks'
import { AuditTimeline } from '../components/AuditTimeline'
import { Card, ErrorAlert, Loading } from '../components/ui'

export function ActivityPage() {
  const [params, setParams] = useSearchParams()
  const positionId = params.get('positionId') ?? undefined
  const positions = usePositions()
  const events = useAuditEvents({ positionId })

  return (
    <main className="page page-narrow">
      <div className="page-header">
        <div>
          <h1>Activity</h1>
          <p className="meta">
            The audit log: who did what, and when. AI evaluations, screening
            runs and every decision, with the reason given.
          </p>
        </div>
        <select
          aria-label="Position"
          style={{ width: 'auto' }}
          value={positionId ?? ''}
          onChange={(e) =>
            setParams(e.target.value ? { positionId: e.target.value } : {})
          }
        >
          <option value="">All positions</option>
          {positions.data?.items.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
      </div>
      <Card>
        {events.isPending ? (
          <Loading lines={5} />
        ) : events.error ? (
          <ErrorAlert error={events.error} />
        ) : (
          <>
            <AuditTimeline events={events.data.items} showLinks />
            {events.data.total > events.data.items.length && (
              <p className="faint">
                Showing the latest {events.data.items.length} of{' '}
                {events.data.total}.
              </p>
            )}
          </>
        )}
      </Card>
      {positionId && (
        <Link to={`/positions/${positionId}`}>← Back to the position</Link>
      )}
    </main>
  )
}
