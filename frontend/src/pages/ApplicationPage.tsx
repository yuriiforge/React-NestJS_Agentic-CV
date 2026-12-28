import { useState } from 'react'
import { Link, useParams } from 'react-router'
import {
  useApplication,
  useAuditEvents,
  useDecisions,
  useEvaluation,
  useEvaluations,
  usePosition,
  useRecordDecision,
  useRunEvaluation,
} from '../api/hooks'
import type {
  Application,
  DecisionKind,
  Evaluation,
  EvaluatorVersion,
} from '../api/types'
import { AuditTimeline } from '../components/AuditTimeline'
import { EvaluationView } from '../components/EvaluationView'
import { EVALUATOR_LABEL, formatDate, formatMonth, timeAgo } from '../format'
import {
  Card,
  DecisionBadge,
  Empty,
  ErrorAlert,
  Loading,
  Tags,
  VerdictBadge,
} from '../components/ui'

export function ApplicationPage() {
  const { applicationId = '' } = useParams()
  const application = useApplication(applicationId)

  if (application.isPending)
    return (
      <main className="page">
        <Card>
          <Loading />
        </Card>
      </main>
    )
  if (application.error)
    return (
      <main className="page">
        <ErrorAlert error={application.error} />
      </main>
    )
  return <ApplicationView application={application.data} />
}

function ApplicationView({ application: a }: { application: Application }) {
  const position = usePosition(a.positionId)
  const evaluations = useEvaluations(a.id)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const current = a.experience.find((j) => j.endDate === null)
  // Default to the newest evaluation until the user picks another.
  const selected = selectedId ?? evaluations.data?.[0]?.id ?? null

  return (
    <main className="page">
      <div className="page-header">
        <div>
          <div className="breadcrumb">
            <Link to="/">Positions</Link> /{' '}
            {position.data ? (
              <Link to={`/positions/${a.positionId}`}>
                {position.data.title}
              </Link>
            ) : (
              '…'
            )}{' '}
            / {a.fullName}
          </div>
          <h1>{a.fullName}</h1>
          <div className="meta">
            {current && (
              <span>
                {current.title} at {current.company}
              </span>
            )}
            <span>{a.totalYearsExperience} years</span>
            <span>applied {timeAgo(a.submittedAt)}</span>
          </div>
        </div>
      </div>

      <div className="grid-main">
        <div className="stack">
          <AssessmentCard
            application={a}
            evaluations={evaluations.data}
            loading={evaluations.isPending}
            error={evaluations.error}
            selectedId={selected}
            onSelect={setSelectedId}
          />
          <CvCard application={a} />
        </div>
        <aside className="stack">
          <DecisionCard
            application={a}
            evaluation={
              evaluations.data?.find((e) => e.id === selected) ?? null
            }
          />
          <Card
            title="Contact"
            subtitle="Visible to recruiters only: never sent to the AI."
          >
            <dl className="stack" style={{ gap: '0.4rem', margin: 0 }}>
              <div>
                <span className="label">Email</span>
                <div>
                  <a href={`mailto:${a.email}`}>{a.email}</a>
                </div>
              </div>
              {a.phone && (
                <div>
                  <span className="label">Phone</span>
                  <div>{a.phone}</div>
                </div>
              )}
              {a.location && (
                <div>
                  <span className="label">Location</span>
                  <div>{a.location}</div>
                </div>
              )}
            </dl>
          </Card>
          <HistoryCard applicationId={a.id} />
        </aside>
      </div>
    </main>
  )
}

function AssessmentCard({
  application,
  evaluations,
  loading,
  error,
  selectedId,
  onSelect,
}: {
  application: Application
  evaluations: Evaluation[] | undefined
  loading: boolean
  error: unknown
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  const run = useRunEvaluation(application)
  const detail = useEvaluation(selectedId)
  const [evaluator, setEvaluator] = useState<EvaluatorVersion>('single-call-v1')

  return (
    <Card
      title="AI assessment"
      subtitle="Advice with evidence. The decision is yours."
      actions={
        <>
          <select
            aria-label="Evaluator"
            value={evaluator}
            onChange={(e) => setEvaluator(e.target.value as EvaluatorVersion)}
            style={{ width: 'auto' }}
          >
            <option value="single-call-v1">
              {EVALUATOR_LABEL['single-call-v1']}
            </option>
            <option value="agent-v1">{EVALUATOR_LABEL['agent-v1']}</option>
          </select>
          <button
            className="btn btn-primary"
            disabled={run.isPending}
            onClick={() =>
              run.mutate(evaluator, { onSuccess: (e) => onSelect(e.id) })
            }
          >
            {run.isPending ? (
              <>
                <span className="spinner" aria-hidden /> Evaluating…
              </>
            ) : evaluations?.length ? (
              'Evaluate again'
            ) : (
              'Evaluate with AI'
            )}
          </button>
        </>
      }
    >
      {run.isPending && (
        <div className="alert alert-info">
          Claude is reading the CV
          {evaluator === 'agent-v1' ? ' and searching it with its tools' : ''}.
          This takes from a few seconds to about a minute.
        </div>
      )}
      <ErrorAlert error={run.error} title="The evaluation didn't go through" />
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorAlert error={error} />
      ) : !evaluations?.length ? (
        !run.isPending && (
          <Empty>Not evaluated yet. Pick an evaluator and run it.</Empty>
        )
      ) : (
        <>
          {evaluations.length > 1 && (
            <div className="row">
              <span className="faint">Evaluations:</span>
              {evaluations.map((e, i) => (
                <button
                  key={e.id}
                  className={`btn btn-sm${e.id === selectedId ? ' btn-primary' : ''}`}
                  onClick={() => onSelect(e.id)}
                  title={`${EVALUATOR_LABEL[e.evaluator]} · ${formatDate(e.createdAt)}`}
                >
                  #{evaluations.length - i}{' '}
                  {e.evaluator === 'agent-v1' ? 'agent' : 'single'} · {e.score}
                </button>
              ))}
            </div>
          )}
          {detail.isPending ? (
            <Loading lines={6} />
          ) : detail.error ? (
            <ErrorAlert error={detail.error} />
          ) : (
            <EvaluationView evaluation={detail.data} />
          )}
        </>
      )}
    </Card>
  )
}

const DECIDED_BY_STORAGE = 'hiring-helper.decided-by'

function DecisionCard({
  application,
  evaluation,
}: {
  application: Application
  evaluation: Evaluation | null
}) {
  const decisions = useDecisions(application.id)
  const record = useRecordDecision(application)
  const [reason, setReason] = useState('')
  const [decidedBy, setDecidedBy] = useState(
    () => localStorage.getItem(DECIDED_BY_STORAGE) ?? '',
  )
  const currentDecision = decisions.data?.[0]

  const decide = (decision: DecisionKind) => {
    const name = decidedBy.trim()
    if (name) localStorage.setItem(DECIDED_BY_STORAGE, name)
    record.mutate(
      {
        decision,
        reason: reason.trim(),
        ...(name ? { decidedBy: name } : {}),
        evaluationId: evaluation?.id ?? null,
      },
      { onSuccess: () => setReason('') },
    )
  }

  return (
    <Card title="Decision">
      {currentDecision ? (
        <div className="row">
          <DecisionBadge decision={currentDecision.decision} />
          <span className="faint">
            by {currentDecision.decidedBy}, {timeAgo(currentDecision.createdAt)}
          </span>
        </div>
      ) : (
        <p className="faint">No decision yet.</p>
      )}
      {evaluation && (
        <p className="faint">
          Based on the{' '}
          {evaluation.evaluator === 'agent-v1' ? 'agent' : 'single-call'}{' '}
          evaluation: <VerdictBadge verdict={evaluation.verdict} />
        </p>
      )}
      <label className="field">
        <span>Reason (optional)</span>
        <textarea
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Why, especially if you go against the AI"
        />
      </label>
      <label className="field">
        <span>Your name</span>
        <input
          value={decidedBy}
          onChange={(e) => setDecidedBy(e.target.value)}
          placeholder="recruiter"
        />
      </label>
      <div className="row">
        <button
          className="btn btn-advance"
          disabled={record.isPending}
          onClick={() => decide('advance')}
        >
          Advance
        </button>
        <button
          className="btn btn-reject"
          disabled={record.isPending}
          onClick={() => decide('reject')}
        >
          Reject
        </button>
      </div>
      <ErrorAlert error={record.error} />

      {decisions.data && decisions.data.length > 0 && (
        <div>
          <div className="label" style={{ marginBottom: '0.4rem' }}>
            History
          </div>
          <ul
            className="stack"
            style={{ gap: '0.6rem', listStyle: 'none', padding: 0 }}
          >
            {decisions.data.map((d) => (
              <li key={d.id}>
                <div className="row">
                  <DecisionBadge decision={d.decision} />
                  {d.followsVerdict === false && (
                    <span className="badge badge-possible">overrode AI</span>
                  )}
                  <span className="faint">
                    {d.decidedBy} · {formatDate(d.createdAt)}
                  </span>
                </div>
                {d.reason && (
                  <p
                    className="muted"
                    style={{ fontSize: '0.9rem', marginTop: 2 }}
                  >
                    {d.reason}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}

function CvCard({ application: a }: { application: Application }) {
  return (
    <Card title="CV">
      <div>
        <div className="label">Skills</div>
        <Tags items={a.skills} />
      </div>
      <div>
        <div className="label" style={{ marginBottom: '0.5rem' }}>
          Experience
        </div>
        {a.experience.length === 0 ? (
          <p className="faint">None listed.</p>
        ) : (
          <ol className="timeline">
            {a.experience.map((j, i) => (
              <li key={i}>
                <span className="timeline-dot dot-neutral" aria-hidden />
                <div className="spread">
                  <strong>
                    {j.title} · {j.company}
                  </strong>
                  <span className="faint">
                    {formatMonth(j.startDate)} – {formatMonth(j.endDate)}
                  </span>
                </div>
                {j.description && (
                  <p className="muted prewrap" style={{ fontSize: '0.92rem' }}>
                    {j.description}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
      {a.education.length > 0 && (
        <div>
          <div className="label">Education</div>
          <ul className="muted">
            {a.education.map((e, i) => (
              <li key={i}>
                {e.degree}, {e.institution}
                {e.graduationYear ? ` (${e.graduationYear})` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
      {a.coverLetter && (
        <div>
          <div className="label">Cover letter</div>
          <p className="prewrap muted">{a.coverLetter}</p>
        </div>
      )}
      {a.links.length > 0 && (
        <div>
          <div className="label">Links</div>
          <ul>
            {a.links.map((l) => (
              <li key={l}>
                <a href={l} target="_blank" rel="noreferrer noopener">
                  {l}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}

function HistoryCard({ applicationId }: { applicationId: string }) {
  const events = useAuditEvents({ applicationId })
  return (
    <Card title="History" subtitle="From the audit log">
      {events.isPending ? (
        <Loading />
      ) : events.error ? (
        <ErrorAlert error={events.error} />
      ) : (
        <AuditTimeline events={events.data.items} />
      )}
    </Card>
  )
}
