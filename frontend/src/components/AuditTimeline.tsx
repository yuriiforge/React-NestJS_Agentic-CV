import { Link } from 'react-router'
import type { AuditEvent } from '../api/types'
import { formatDate, formatUsd, VERDICT_LABEL } from '../format'

const TITLE: Record<AuditEvent['action'], string> = {
  'position.created': 'Position created',
  'application.submitted': 'Application submitted',
  'evaluation.created': 'AI evaluation',
  'evaluation.failed': 'AI evaluation failed',
  'screening.started': 'Screening run started',
  'screening.finished': 'Screening run finished',
  'decision.recorded': 'Decision',
}

function describe(e: AuditEvent): string {
  const d = e.details
  switch (e.action) {
    case 'position.created':
      return String(d.title ?? '')
    case 'evaluation.created':
      return `${VERDICT_LABEL[d.verdict as keyof typeof VERDICT_LABEL] ?? d.verdict}, score ${d.score} · ${d.evaluator} · ${formatUsd(d.costUsd as number | null)}`
    case 'evaluation.failed':
      return String(d.error ?? '')
    case 'screening.started':
      return `${d.applications} application(s) with ${d.evaluator}, budget ${formatUsd(d.maxCostUsd as number)}`
    case 'screening.finished':
      return `${d.reason ? String(d.reason) : `Run ${String(d.status)}`}${typeof d.spentUsd === 'number' ? ` · ${formatUsd(d.spentUsd)} spent` : ''}`
    case 'decision.recorded': {
      const verb = d.decision === 'advance' ? 'Advanced' : 'Rejected'
      const ai =
        d.followsVerdict === true
          ? ' (as the AI suggested)'
          : d.followsVerdict === false
            ? ' (overriding the AI)'
            : ''
      return `${verb}${ai}${d.reason ? `: "${d.reason}"` : ''}`
    }
    default:
      return ''
  }
}

function dotClass(e: AuditEvent): string {
  if (e.action === 'evaluation.failed') return 'dot-notfit'
  if (e.action === 'decision.recorded')
    return e.details.decision === 'advance' ? 'dot-strong' : 'dot-notfit'
  if (e.action === 'application.submitted' || e.action === 'position.created')
    return 'dot-neutral'
  return ''
}

/** The audit log as a timeline, newest first. */
export function AuditTimeline({
  events,
  showLinks = false,
}: {
  events: AuditEvent[]
  showLinks?: boolean
}) {
  if (events.length === 0) return <p className="faint">Nothing recorded yet.</p>
  return (
    <ol className="timeline">
      {events.map((e) => (
        <li key={e.id}>
          <span className={`timeline-dot ${dotClass(e)}`} aria-hidden />
          <div className="spread">
            <strong>{TITLE[e.action]}</strong>
            <span className="faint">{formatDate(e.createdAt)}</span>
          </div>
          <div className="muted" style={{ fontSize: '0.9rem' }}>
            {describe(e)}
          </div>
          <div className="faint">
            by {e.actor}
            {showLinks && e.applicationId && (
              <>
                {' '}
                · <Link to={`/applications/${e.applicationId}`}>candidate</Link>
              </>
            )}
            {showLinks && e.positionId && !e.applicationId && (
              <>
                {' '}
                · <Link to={`/positions/${e.positionId}`}>position</Link>
              </>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}
