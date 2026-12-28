import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { ApiError } from '../api/client'
import { usePosition, useSubmitApplication } from '../api/hooks'
import type {
  Application,
  CreateApplicationInput,
  EducationEntry,
  ExperienceEntry,
} from '../api/types'
import { Field, TagInput } from '../components/fields'
import { Card, ErrorAlert, Loading, Tags } from '../components/ui'

const emptyJob = (): ExperienceEntry => ({
  title: '',
  company: '',
  startDate: '',
  endDate: null,
  description: '',
})
const emptySchool = (): EducationEntry => ({
  degree: '',
  institution: '',
  graduationYear: null,
})

const blank: CreateApplicationInput = {
  fullName: '',
  email: '',
  phone: null,
  location: null,
  totalYearsExperience: 0,
  skills: [],
  experience: [emptyJob()],
  education: [],
  coverLetter: '',
  links: [],
}

/** A plausible candidate for the position, so a demo takes one click. */
function exampleFor(
  mustHave: string[],
  niceToHave: string[],
): CreateApplicationInput {
  const n = Math.floor(Math.random() * 900) + 100
  const skills = [...mustHave, ...niceToHave.slice(0, 1)].slice(0, 12)
  return {
    fullName: `Demo Candidate ${n}`,
    email: `demo.candidate.${n}@example.com`,
    phone: null,
    location: 'Kyiv, Ukraine',
    totalYearsExperience: 5,
    skills,
    experience: [
      {
        title: 'Senior Engineer',
        company: 'Example Systems',
        startDate: '2022-01',
        endDate: null,
        description: `Day-to-day work with ${mustHave.slice(0, 3).join(', ')}. Led a team of three and owned releases.`,
      },
      {
        title: 'Engineer',
        company: 'Sample Labs',
        startDate: '2019-06',
        endDate: '2021-12',
        description: `Built product features using ${mustHave.slice(-2).join(' and ')}.`,
      },
    ],
    education: [
      {
        degree: 'BSc Computer Science',
        institution: 'Example University',
        graduationYear: 2019,
      },
    ],
    coverLetter:
      'I like owning features end to end and working closely with the people who use them.',
    links: [],
  }
}

export function ApplyPage() {
  const { positionId = '' } = useParams()
  const position = usePosition(positionId)
  const submit = useSubmitApplication(positionId)
  const [form, setForm] = useState<CreateApplicationInput>(blank)
  const [submitted, setSubmitted] = useState<Application | null>(null)

  const set = <K extends keyof CreateApplicationInput>(
    key: K,
    value: CreateApplicationInput[K],
  ) => setForm((f) => ({ ...f, [key]: value }))
  const setJob = (i: number, patch: Partial<ExperienceEntry>) =>
    set(
      'experience',
      form.experience.map((j, k) => (k === i ? { ...j, ...patch } : j)),
    )
  const setSchool = (i: number, patch: Partial<EducationEntry>) =>
    set(
      'education',
      form.education.map((s, k) => (k === i ? { ...s, ...patch } : s)),
    )

  const apiError = submit.error instanceof ApiError ? submit.error : null
  const errorsFor = (path: string) => apiError?.forField(path) ?? []

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    submit.mutate(
      {
        ...form,
        phone: form.phone?.trim() || null,
        location: form.location?.trim() || null,
        // Empty rows the candidate added but didn't fill in are left out.
        experience: form.experience.filter(
          (j) => j.title || j.company || j.startDate,
        ),
        education: form.education.filter((s) => s.degree || s.institution),
      },
      { onSuccess: (application) => setSubmitted(application) },
    )
  }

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

  if (submitted) {
    return (
      <main className="page page-narrow">
        <Card>
          <div className="alert alert-success">
            <strong>Application submitted.</strong> Thank you,{' '}
            {submitted.fullName}.
          </div>
          <p className="muted">
            In a real deployment the candidate would stop here. For the demo you
            can open it as the recruiter sees it, and screen it with AI.
          </p>
          <div className="row">
            <Link
              className="btn btn-primary"
              to={`/applications/${submitted.id}`}
            >
              Open as recruiter
            </Link>
            <Link className="btn" to={`/positions/${p.id}`}>
              Back to the position
            </Link>
            <button
              className="btn btn-ghost"
              onClick={() => {
                setSubmitted(null)
                setForm(blank)
                submit.reset()
              }}
            >
              Submit another
            </button>
          </div>
        </Card>
      </main>
    )
  }

  if (p.status !== 'open') {
    return (
      <main className="page page-narrow">
        <div className="alert alert-warn">
          This position is closed and no longer accepts applications.
        </div>
      </main>
    )
  }

  return (
    <main className="page">
      <div className="page-header">
        <div>
          <div className="breadcrumb">
            <Link to="/">Positions</Link> /{' '}
            <Link to={`/positions/${p.id}`}>{p.title}</Link> / Apply
          </div>
          <h1>Apply: {p.title}</h1>
          <p className="meta">
            {p.location} · at least {p.minYearsExperience} years
          </p>
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => setForm(exampleFor(p.mustHave, p.niceToHave))}
        >
          Fill with an example
        </button>
      </div>

      <div className="grid-main">
        <form className="stack" onSubmit={onSubmit} noValidate>
          <Card
            title="About you"
            subtitle="Your contact details go to the recruiter only. The AI screener never sees them."
          >
            <div className="form-row">
              <Field label="Full name" errors={errorsFor('fullName')}>
                {(id) => (
                  <input
                    id={id}
                    value={form.fullName}
                    onChange={(e) => set('fullName', e.target.value)}
                  />
                )}
              </Field>
              <Field label="Email" errors={errorsFor('email')}>
                {(id) => (
                  <input
                    id={id}
                    type="email"
                    value={form.email}
                    onChange={(e) => set('email', e.target.value)}
                  />
                )}
              </Field>
            </div>
            <div className="form-row">
              <Field label="Phone (optional)" errors={errorsFor('phone')}>
                {(id) => (
                  <input
                    id={id}
                    value={form.phone ?? ''}
                    onChange={(e) => set('phone', e.target.value)}
                  />
                )}
              </Field>
              <Field label="Location (optional)" errors={errorsFor('location')}>
                {(id) => (
                  <input
                    id={id}
                    value={form.location ?? ''}
                    onChange={(e) => set('location', e.target.value)}
                  />
                )}
              </Field>
            </div>
          </Card>

          <Card title="Skills">
            <div className="form-row">
              <Field
                label="Years of experience"
                errors={errorsFor('totalYearsExperience')}
              >
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min={0}
                    max={60}
                    value={form.totalYearsExperience}
                    onChange={(e) =>
                      set('totalYearsExperience', Number(e.target.value))
                    }
                  />
                )}
              </Field>
            </div>
            <Field
              label="Skills"
              errors={errorsFor('skills')}
              hint="Press Enter after each skill."
            >
              {(id) => (
                <TagInput
                  id={id}
                  values={form.skills}
                  onChange={(v) => set('skills', v)}
                  placeholder="e.g. TypeScript"
                />
              )}
            </Field>
          </Card>

          <Card
            title="Experience"
            subtitle="The screener looks for evidence in what you did at each job, not only in the skills list."
            actions={
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  set('experience', [...form.experience, emptyJob()])
                }
              >
                Add a job
              </button>
            }
          >
            {errorsFor('experience').length > 0 && (
              <ErrorAlert error={new ApiError(400, errorsFor('experience'))} />
            )}
            {form.experience.length === 0 && (
              <p className="faint">No jobs added.</p>
            )}
            {form.experience.map((job, i) => {
              const err = (f: string) =>
                apiError?.forField(`experience.${i}.${f}`) ?? []
              return (
                <div key={i} className="sub-card">
                  <div className="form-row">
                    <Field label="Title" errors={err('title')}>
                      {(id) => (
                        <input
                          id={id}
                          value={job.title}
                          onChange={(e) => setJob(i, { title: e.target.value })}
                        />
                      )}
                    </Field>
                    <Field label="Company" errors={err('company')}>
                      {(id) => (
                        <input
                          id={id}
                          value={job.company}
                          onChange={(e) =>
                            setJob(i, { company: e.target.value })
                          }
                        />
                      )}
                    </Field>
                  </div>
                  <div className="form-row">
                    <Field label="From" errors={err('startDate')}>
                      {(id) => (
                        <input
                          id={id}
                          type="month"
                          value={job.startDate}
                          onChange={(e) =>
                            setJob(i, { startDate: e.target.value })
                          }
                        />
                      )}
                    </Field>
                    <Field label="To" errors={err('endDate')}>
                      {(id) => (
                        <input
                          id={id}
                          type="month"
                          disabled={job.endDate === null}
                          value={job.endDate ?? ''}
                          onChange={(e) =>
                            setJob(i, { endDate: e.target.value })
                          }
                        />
                      )}
                    </Field>
                  </div>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={job.endDate === null}
                      onChange={(e) =>
                        setJob(i, { endDate: e.target.checked ? null : '' })
                      }
                    />
                    I work here now
                  </label>
                  <Field label="What you did" errors={err('description')}>
                    {(id) => (
                      <textarea
                        id={id}
                        rows={3}
                        value={job.description}
                        onChange={(e) =>
                          setJob(i, { description: e.target.value })
                        }
                      />
                    )}
                  </Field>
                  <div className="row" style={{ justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() =>
                        set(
                          'experience',
                          form.experience.filter((_, k) => k !== i),
                        )
                      }
                    >
                      Remove
                    </button>
                  </div>
                </div>
              )
            })}
          </Card>

          <Card
            title="Education"
            actions={
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  set('education', [...form.education, emptySchool()])
                }
              >
                Add
              </button>
            }
          >
            {form.education.length === 0 && (
              <p className="faint">None added.</p>
            )}
            {form.education.map((s, i) => {
              const err = (f: string) =>
                apiError?.forField(`education.${i}.${f}`) ?? []
              return (
                <div key={i} className="sub-card">
                  <div className="form-row">
                    <Field label="Degree" errors={err('degree')}>
                      {(id) => (
                        <input
                          id={id}
                          value={s.degree}
                          onChange={(e) =>
                            setSchool(i, { degree: e.target.value })
                          }
                        />
                      )}
                    </Field>
                    <Field label="Institution" errors={err('institution')}>
                      {(id) => (
                        <input
                          id={id}
                          value={s.institution}
                          onChange={(e) =>
                            setSchool(i, { institution: e.target.value })
                          }
                        />
                      )}
                    </Field>
                    <Field label="Year" errors={err('graduationYear')}>
                      {(id) => (
                        <input
                          id={id}
                          type="number"
                          value={s.graduationYear ?? ''}
                          onChange={(e) =>
                            setSchool(i, {
                              graduationYear: e.target.value
                                ? Number(e.target.value)
                                : null,
                            })
                          }
                        />
                      )}
                    </Field>
                  </div>
                  <div className="row" style={{ justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() =>
                        set(
                          'education',
                          form.education.filter((_, k) => k !== i),
                        )
                      }
                    >
                      Remove
                    </button>
                  </div>
                </div>
              )
            })}
          </Card>

          <Card title="Cover letter and links">
            <Field
              label="Cover letter (optional)"
              errors={errorsFor('coverLetter')}
            >
              {(id) => (
                <textarea
                  id={id}
                  rows={5}
                  value={form.coverLetter}
                  onChange={(e) => set('coverLetter', e.target.value)}
                />
              )}
            </Field>
            <Field
              label="Links (optional)"
              errors={errorsFor('links')}
              hint="GitHub, portfolio, LinkedIn: full https:// addresses, up to 5."
            >
              {(id) => (
                <TagInput
                  id={id}
                  values={form.links}
                  onChange={(v) => set('links', v)}
                  placeholder="https://github.com/you"
                />
              )}
            </Field>
          </Card>

          {apiError && apiError.status !== 400 && (
            <ErrorAlert error={apiError} />
          )}
          {apiError?.status === 400 && (
            <div className="alert alert-error">
              Some fields need fixing: see the messages above.
            </div>
          )}
          <div className="form-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submit.isPending}
            >
              {submit.isPending ? 'Submitting…' : 'Submit application'}
            </button>
          </div>
        </form>

        <aside className="stack">
          <Card title="The position">
            <p className="prewrap muted">{p.description}</p>
            <div>
              <div className="label">Must-have</div>
              <Tags items={p.mustHave} variant="must" />
            </div>
            <div>
              <div className="label">Nice-to-have</div>
              <Tags items={p.niceToHave} />
            </div>
          </Card>
        </aside>
      </div>
    </main>
  )
}
