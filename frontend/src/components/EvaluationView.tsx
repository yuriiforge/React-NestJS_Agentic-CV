import type { AgentStep, EvaluationDetail } from '../api/types'
import {
  EVALUATOR_LABEL,
  formatDate,
  formatDuration,
  formatUsd,
  REQUIREMENT_LABEL,
} from '../format'
import { Score, VerdictBadge } from './ui'

const STATUS_ICON = { met: '✓', partially_met: '½', not_met: '✕', unclear: '?' }

/** One evaluation: verdict, evidence per requirement, concerns, questions, and how it was made. */
export function EvaluationView({
  evaluation: e,
}: {
  evaluation: EvaluationDetail
}) {
  const tokens =
    e.usage.inputTokens +
    e.usage.cacheReadInputTokens +
    e.usage.cacheCreationInputTokens
  return (
    <div className="stack">
      <div className="spread">
        <div className="row">
          <VerdictBadge verdict={e.verdict} />
          <Score score={e.score} verdict={e.verdict} />
        </div>
        <span className="faint">
          {EVALUATOR_LABEL[e.evaluator] ?? e.evaluator} ·{' '}
          {formatDate(e.createdAt)}
        </span>
      </div>
      <p>{e.summary}</p>

      <div className="stats">
        <div className="stat">
          <b>{formatUsd(e.costUsd)}</b>
          <span>cost</span>
        </div>
        <div className="stat">
          <b>{formatDuration(e.durationMs)}</b>
          <span>time</span>
        </div>
        <div className="stat">
          <b>{tokens.toLocaleString()}</b>
          <span>tokens in</span>
        </div>
        <div className="stat">
          <b>{e.usage.outputTokens.toLocaleString()}</b>
          <span>tokens out</span>
        </div>
        {e.steps !== null && (
          <div className="stat">
            <b>{e.steps}</b>
            <span>agent turns</span>
          </div>
        )}
      </div>

      <div>
        <h3>Requirements</h3>
        <ul className="req-list">
          {e.requirements.map((r) => (
            <li key={r.requirement} className="req">
              <span
                className={`req-icon req-${r.status}`}
                aria-label={REQUIREMENT_LABEL[r.status]}
              >
                {STATUS_ICON[r.status]}
              </span>
              <div>
                <div className="req-title">
                  {r.requirement}
                  <span
                    className={`tag${r.kind === 'must_have' ? ' tag-must' : ''}`}
                  >
                    {r.kind === 'must_have' ? 'must-have' : 'nice-to-have'}
                  </span>
                  <span className="faint">{REQUIREMENT_LABEL[r.status]}</span>
                </div>
                <div className="req-evidence">{r.evidence}</div>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="grid-2">
        <div>
          <h3>Concerns</h3>
          {e.concerns.length === 0 ? (
            <p className="faint">None raised.</p>
          ) : (
            <ul className="muted">
              {e.concerns.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h3>Interview questions</h3>
          <ul className="muted">
            {e.interviewQuestions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
      </div>

      {e.trace && (
        <div>
          <h3>How the agent worked</h3>
          <p className="faint" style={{ marginBottom: '0.75rem' }}>
            Each turn: what it called, with what input, and what came back.{' '}
            {e.model}
          </p>
          <AgentTrace steps={e.trace} />
        </div>
      )}
    </div>
  )
}

function AgentTrace({ steps }: { steps: AgentStep[] }) {
  return (
    <ol className="timeline">
      {steps.map((s) => {
        const submitted = s.toolCalls.some(
          (c) => c.name === 'submit_evaluation' && !c.isError,
        )
        return (
          <li key={s.step}>
            <span
              className={`timeline-dot${submitted ? ' dot-strong' : ''}`}
              aria-hidden
            />
            <div className="spread">
              <strong>Turn {s.step}</strong>
              <span className="faint">
                {formatDuration(s.durationMs)} · {formatUsd(s.costUsd)} ·{' '}
                {(
                  s.usage.inputTokens +
                  s.usage.cacheReadInputTokens +
                  s.usage.cacheCreationInputTokens
                ).toLocaleString()}{' '}
                in
                {s.usage.cacheReadInputTokens > 0 &&
                  ` (${s.usage.cacheReadInputTokens.toLocaleString()} cached)`}{' '}
                / {s.usage.outputTokens.toLocaleString()} out
              </span>
            </div>
            {s.text && (
              <p className="muted" style={{ marginTop: 4 }}>
                {s.text}
              </p>
            )}
            {s.toolCalls.map((c, i) => (
              <details key={i} className="tool-call">
                <summary>
                  <span className="tool-name">{c.name}</span>
                  <span className="faint">
                    {summarizeInput(c.name, c.input)}
                  </span>
                  {c.isError && (
                    <span className="badge badge-notfit">rejected</span>
                  )}
                </summary>
                <pre>{JSON.stringify(c.input, null, 2)}</pre>
                <pre>{c.output}</pre>
              </details>
            ))}
          </li>
        )
      })}
    </ol>
  )
}

function summarizeInput(name: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>
  if (name === 'search_cv')
    return i.query
      ? `"${String(i.query)}" in ${String(i.section)}`
      : `read ${String(i.section)}`
  if (name === 'calculate_experience')
    return i.mentions ? `jobs mentioning "${String(i.mentions)}"` : 'all jobs'
  if (name === 'submit_evaluation')
    return `verdict: ${String(i.verdict)}, score ${String(i.score)}`
  return ''
}
