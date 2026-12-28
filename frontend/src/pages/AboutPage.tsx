import { Link } from 'react-router'
import { useMeta } from '../api/hooks'
import { Card } from '../components/ui'

export function AboutPage() {
  const meta = useMeta()
  return (
    <main className="page page-narrow">
      <div>
        <h1>How it works</h1>
        <p className="meta">
          Hiring Helper does the first read of job applications with Claude, and
          leaves every decision to a person.
        </p>
      </div>

      {meta.data?.llmMode === 'mock' && (
        <div className="alert alert-warn">
          This copy runs in demo mode: instead of Claude, simple keyword rules
          write the assessments, so everything below works the same way but the
          judgement is much cruder.
        </div>
      )}

      <Card title="Try it in three steps">
        <ol className="stack" style={{ gap: '0.6rem' }}>
          <li>
            Open a <Link to="/">position</Link>. The demo comes with three, and
            eleven sample candidates between them. Two of the candidates are
            built to trick the screener.
          </li>
          <li>
            Press <b>Screen all candidates</b>. Claude reads each CV against the
            requirements, and the table ranks them by score as the results
            arrive.
          </li>
          <li>
            Open a candidate to see the evidence for every requirement, then{' '}
            <b>Advance</b> or <b>Reject</b>. You can also add your own candidate
            through the position's <b>Application form</b>.
          </li>
        </ol>
      </Card>

      <Card title="What the AI does">
        <ul className="stack" style={{ gap: '0.4rem' }}>
          <li>
            Checks every requirement as met, partially met, not met or unclear,
            quoting the evidence from the CV.
          </li>
          <li>
            Counts years of experience from the job dates, rather than trusting
            the number the candidate typed.
          </li>
          <li>
            Gives a verdict and a score (strong fit 75–100, possible fit 45–74,
            not a fit 0–44), concerns to look into, and interview questions.
          </li>
        </ul>
        <p className="muted">
          It never sees the candidate's name, email, phone or location, and it
          doesn't decide anything. A recruiter does, and the decision is logged
          with whether it followed the AI or overrode it.
        </p>
      </Card>

      <Card title="Two ways to screen">
        <p>
          <b>Single call (v1)</b>: the whole CV in one request, the answer in a
          fixed format. Fast and cheap.
        </p>
        <p>
          <b>Agent with tools (v2)</b>: Claude starts from an outline of the CV
          and looks up the evidence itself: it searches the job descriptions and
          counts experience with a tool, then submits. Slower, and the screening
          shows every step it took.
        </p>
        <p className="muted">
          Both are measured against labeled sample candidates in an automated
          eval, so a change to either is judged by numbers, not impressions.
        </p>
      </Card>

      <Card title="Built-in safeguards">
        <ul className="stack" style={{ gap: '0.4rem' }}>
          <li>
            The CV is treated as data: a candidate who writes instructions to
            the AI is flagged, not obeyed.
          </li>
          <li>
            A skill listed with no job behind it counts as partially met at
            best, so keyword stuffing doesn't work.
          </li>
          <li>
            Spending limits for each evaluation, each screening run and each
            day, and an audit log of everything on the{' '}
            <Link to="/activity">Activity</Link> page.
          </li>
        </ul>
      </Card>
    </main>
  )
}
