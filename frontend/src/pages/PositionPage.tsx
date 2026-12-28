import { useState } from 'react'
import { Link, useParams } from 'react-router'
import {
  usePosition,
  useRanking,
  useScreeningRuns,
  useStartScreening,
} from '../api/hooks'
import type { EvaluatorVersion, ScreeningRun } from '../api/types'
import { EVALUATOR_LABEL, formatUsd, timeAgo } from '../format'
import {
  Card,
  DecisionBadge,
  Empty,
  ErrorAlert,
  ItemStatusBadge,
  Loading,
  RunStatusBadge,
  Score,
  Tags,
  VerdictBadge,
} from '../components/ui'

export function PositionPage() {
  const { positionId = '' } = useParams()
  const position = usePosition(positionId)
  const [evaluator, setEvaluator] = useState<EvaluatorVersion>('single-call-v1')

  if (position.isPending)
    return (
      <main className="page">
        <Card>
          <Loading />
        </Card>
      </main>
    )
  if (position.error)
    return (
      <main className="page">
        <ErrorAlert error={position.error} />
      </main>
    )
  const p = position.data

  return (
    <main className="page">
      <div className="page-header">
        <div>
          <div className="breadcrumb">
            <Link to="/">Positions</Link> / {p.title}
          </div>
          <h1>{p.title}</h1>
          <div className="meta">
            <span>{p.location}</span>
            <span>·</span>
            <span>at least {p.minYearsExperience} years</span>
            <span
              className={`badge ${p.status === 'open' ? 'badge-strong' : 'badge-neutral'}`}
            >
              {p.status === 'open' ? 'Open' : 'Closed'}
            </span>
          </div>
        </div>
        <div className="row">
          <Link className="btn" to={`/activity?positionId=${p.id}`}>
            Activity
          </Link>
          <Link className="btn btn-primary" to={`/positions/${p.id}/apply`}>
            Application form
          </Link>
        </div>
      </div>

      <div className="grid-main">
        <div className="stack">
          <ScreeningPanel
            positionId={p.id}
            evaluator={evaluator}
            onEvaluatorChange={setEvaluator}
          />
          <RankingCard positionId={p.id} evaluator={evaluator} />
        </div>
        <aside className="stack">
          <Card title="Requirements">
            <div>
              <div className="label">Must-have</div>
              <Tags items={p.mustHave} variant="must" />
            </div>
            <div>
              <div className="label">Nice-to-have</div>
              <Tags items={p.niceToHave} />
            </div>
          </Card>
          <Card title="Description">
            <p className="prewrap muted">{p.description}</p>
          </Card>
        </aside>
      </div>
    </main>
  )
}

function ScreeningPanel({
  positionId,
  evaluator,
  onEvaluatorChange,
}: {
  positionId: string
  evaluator: EvaluatorVersion
  onEvaluatorChange: (e: EvaluatorVersion) => void
}) {
  const runs = useScreeningRuns(positionId)
  const start = useStartScreening(positionId)
  const [rescreen, setRescreen] = useState(false)
  const latest = runs.data?.[0]
  const running = latest?.status === 'running'

  return (
    <Card
      title="AI screening"
      subtitle="Claude reads each CV against the requirements. You make the decisions."
    >
      <div className="row">
        <select
          aria-label="Evaluator"
          value={evaluator}
          onChange={(e) =>
            onEvaluatorChange(e.target.value as EvaluatorVersion)
          }
          style={{ width: 'auto' }}
        >
          <option value="single-call-v1">
            {EVALUATOR_LABEL['single-call-v1']}
          </option>
          <option value="agent-v1">{EVALUATOR_LABEL['agent-v1']}</option>
        </select>
        <label className="check">
          <input
            type="checkbox"
            checked={rescreen}
            onChange={(e) => setRescreen(e.target.checked)}
          />
          Screen again those already screened
        </label>
        <div className="topbar-spacer" />
        <button
          className="btn btn-primary"
          disabled={running || start.isPending}
          onClick={() => start.mutate({ evaluator, rescreen })}
        >
          {running ? (
            <>
              <span className="spinner" aria-hidden /> Screening…
            </>
          ) : (
            'Screen all candidates'
          )}
        </button>
      </div>
      <ErrorAlert error={start.error} />
      {latest ? (
        <RunProgress run={latest} />
      ) : runs.isPending ? null : (
        <p className="faint">
          No screening yet. Candidates not screened by this evaluator will be
          evaluated.
        </p>
      )}
    </Card>
  )
}

function RunProgress({ run }: { run: ScreeningRun }) {
  const { counts } = run
  const pct = (n: number) => `${counts.total ? (n / counts.total) * 100 : 0}%`
  const firstError = run.items.find((i) => i.error)?.error
  const [open, setOpen] = useState(false)

  return (
    <div className="stack" style={{ gap: '0.6rem' }}>
      <div className="spread">
        <div className="row">
          <RunStatusBadge status={run.status} />
          <span className="faint">
            {EVALUATOR_LABEL[run.evaluator] ?? run.evaluator} · started{' '}
            {timeAgo(run.createdAt)}
          </span>
        </div>
        <span className="faint">
          {formatUsd(run.costUsd)} of {formatUsd(run.maxCostUsd)} budget
        </span>
      </div>
      {counts.total === 0 ? (
        <p className="faint">
          Nothing to screen: every candidate already has an evaluation from this
          evaluator.
        </p>
      ) : (
        <>
          <div
            className="progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={counts.total}
            aria-valuenow={counts.succeeded + counts.failed + counts.skipped}
          >
            <span
              style={{
                width: pct(counts.succeeded),
                background: 'var(--strong)',
              }}
            />
            <span
              style={{ width: pct(counts.failed), background: 'var(--notfit)' }}
            />
            <span
              style={{
                width: pct(counts.skipped),
                background: 'var(--possible)',
              }}
            />
            <span
              style={{ width: pct(counts.running), background: 'var(--info)' }}
            />
          </div>
          <div className="spread">
            <div className="legend">
              <span>
                <i style={{ background: 'var(--strong)' }} />
                {counts.succeeded} done
              </span>
              <span>
                <i style={{ background: 'var(--info)' }} />
                {counts.running} in progress
              </span>
              <span>
                <i style={{ background: 'var(--border-strong)' }} />
                {counts.pending} queued
              </span>
              {counts.failed > 0 && (
                <span>
                  <i style={{ background: 'var(--notfit)' }} />
                  {counts.failed} failed
                </span>
              )}
              {counts.skipped > 0 && (
                <span>
                  <i style={{ background: 'var(--possible)' }} />
                  {counts.skipped} skipped
                </span>
              )}
            </div>
            <button className="btn-link" onClick={() => setOpen(!open)}>
              {open ? 'Hide details' : 'Details'}
            </button>
          </div>
        </>
      )}
      {firstError && run.status !== 'running' && (
        <div className="alert alert-warn">{firstError}</div>
      )}
      {open && (
        <div className="table-wrap">
          <table>
            <tbody>
              {run.items.map((i) => (
                <tr key={i.applicationId}>
                  <td>
                    <Link to={`/applications/${i.applicationId}`}>
                      {i.fullName}
                    </Link>
                  </td>
                  <td>
                    <ItemStatusBadge status={i.status} />
                  </td>
                  <td>{i.verdict && <VerdictBadge verdict={i.verdict} />}</td>
                  <td className="faint">{i.error}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function RankingCard({
  positionId,
  evaluator,
}: {
  positionId: string
  evaluator: EvaluatorVersion
}) {
  const ranking = useRanking(positionId, evaluator)
  const items = ranking.data?.items ?? []
  const screened = items.filter((i) => i.evaluation).length

  return (
    <Card
      flush
      title="Candidates"
      subtitle={
        ranking.data
          ? `${items.length} applied · ${screened} screened by ${EVALUATOR_LABEL[evaluator]}, best score first`
          : undefined
      }
    >
      {ranking.isPending ? (
        <Loading />
      ) : ranking.error ? (
        <div className="card-body">
          <ErrorAlert error={ranking.error} />
        </div>
      ) : items.length === 0 ? (
        <Empty
          action={
            <Link className="btn" to={`/positions/${positionId}/apply`}>
              Open the application form
            </Link>
          }
        >
          No applications yet.
        </Empty>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th className="num">#</th>
                <th>Candidate</th>
                <th>Score</th>
                <th>AI verdict</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody>
              {items.map(
                ({ rank, application: a, evaluation: e, decision: d }) => (
                  <tr key={a.id}>
                    <td className="num faint">{rank ?? '–'}</td>
                    <td style={{ maxWidth: 380 }}>
                      <Link to={`/applications/${a.id}`} className="cell-title">
                        {a.fullName}
                      </Link>
                      <div className="cell-sub">
                        {a.currentTitle ?? 'No current job'} ·{' '}
                        {a.totalYearsExperience} yrs
                      </div>
                      {e && (
                        <div className="cell-sub" style={{ marginTop: 4 }}>
                          {e.summary}
                        </div>
                      )}
                    </td>
                    <td>
                      {e ? (
                        <Score score={e.score} verdict={e.verdict} />
                      ) : (
                        <span className="faint">Not screened</span>
                      )}
                    </td>
                    <td>{e && <VerdictBadge verdict={e.verdict} />}</td>
                    <td>
                      {d ? (
                        <div>
                          <DecisionBadge decision={d.decision} />
                          <div className="cell-sub">by {d.decidedBy}</div>
                        </div>
                      ) : (
                        <span className="faint">Pending</span>
                      )}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
