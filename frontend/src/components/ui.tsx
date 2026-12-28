import type { ReactNode } from 'react'
import { ApiError } from '../api/client'
import { VERDICT_LABEL } from '../format'
import type { DecisionKind, ItemStatus, RunStatus, Verdict } from '../api/types'

// ---- verdicts and scores ----------------------------------------------------------

const VERDICT_CLASS: Record<Verdict, string> = {
  strong_fit: 'badge-strong',
  possible_fit: 'badge-possible',
  not_fit: 'badge-notfit',
}
const VERDICT_COLOR: Record<Verdict, string> = {
  strong_fit: 'var(--strong)',
  possible_fit: 'var(--possible)',
  not_fit: 'var(--notfit)',
}

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  return (
    <span className={`badge ${VERDICT_CLASS[verdict]}`}>
      {VERDICT_LABEL[verdict]}
    </span>
  )
}

export function Score({ score, verdict }: { score: number; verdict: Verdict }) {
  return (
    <span className="score" title={`Score ${score} of 100`}>
      <span className="score-bar" aria-hidden>
        <span
          style={{ width: `${score}%`, background: VERDICT_COLOR[verdict] }}
        />
      </span>
      {score}
    </span>
  )
}

export function DecisionBadge({ decision }: { decision: DecisionKind }) {
  return decision === 'advance' ? (
    <span className="badge badge-strong">Advanced</span>
  ) : (
    <span className="badge badge-notfit">Rejected</span>
  )
}

const RUN_STATUS: Record<RunStatus, [string, string]> = {
  running: ['Running', 'badge-info'],
  completed: ['Completed', 'badge-strong'],
  budget_exceeded: ['Budget spent', 'badge-possible'],
  failed: ['Stopped', 'badge-notfit'],
  interrupted: ['Interrupted', 'badge-possible'],
}
export function RunStatusBadge({ status }: { status: RunStatus }) {
  const [label, cls] = RUN_STATUS[status]
  return (
    <span className={`badge ${cls}`}>
      {status === 'running' && <span className="spinner" aria-hidden />}
      {label}
    </span>
  )
}

const ITEM_STATUS: Record<ItemStatus, [string, string]> = {
  pending: ['Queued', 'badge-neutral'],
  running: ['Evaluating', 'badge-info'],
  succeeded: ['Done', 'badge-strong'],
  failed: ['Failed', 'badge-notfit'],
  skipped: ['Skipped', 'badge-possible'],
}
export function ItemStatusBadge({ status }: { status: ItemStatus }) {
  const [label, cls] = ITEM_STATUS[status]
  return <span className={`badge ${cls}`}>{label}</span>
}

// ---- feedback -----------------------------------------------------------------------

export function ErrorAlert({
  error,
  title,
}: {
  error: unknown
  title?: string
}) {
  if (!error) return null
  const messages =
    error instanceof ApiError
      ? error.messages
      : [error instanceof Error ? error.message : String(error)]
  return (
    <div className="alert alert-error" role="alert">
      {title && <strong>{title}</strong>}
      {messages.length === 1 && !title ? (
        messages[0]
      ) : (
        <ul>
          {messages.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function Empty({
  children,
  action,
}: {
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <div>{children}</div>
      {action}
    </div>
  )
}

export function Loading({ lines = 3 }: { lines?: number }) {
  return (
    <div className="card-body" aria-busy="true" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => (
        <div
          key={i}
          className="skeleton"
          style={{ width: `${90 - i * 15}%` }}
        />
      ))}
    </div>
  )
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  flush = false,
}: {
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children: ReactNode
  /** No padding: for tables and tabs that run to the edges. */
  flush?: boolean
}) {
  return (
    <section className="card">
      {(title || actions) && (
        <div className="card-header">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      {flush ? children : <div className="card-body">{children}</div>}
    </section>
  )
}

export function Tags({
  items,
  variant,
}: {
  items: string[]
  variant?: 'must'
}) {
  if (items.length === 0) return <span className="faint">None</span>
  return (
    <div className="tags">
      {items.map((item) => (
        <span key={item} className={`tag${variant ? ` tag-${variant}` : ''}`}>
          {item}
        </span>
      ))}
    </div>
  )
}
