import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ApiError } from '../api/client'
import { useCreatePosition } from '../api/hooks'
import { Field, TagInput } from '../components/fields'
import { Card, ErrorAlert } from '../components/ui'

export function NewPositionPage() {
  const navigate = useNavigate()
  const create = useCreatePosition()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [mustHave, setMustHave] = useState<string[]>([])
  const [niceToHave, setNiceToHave] = useState<string[]>([])
  const [minYears, setMinYears] = useState(0)
  const [location, setLocation] = useState('Remote')

  const apiError = create.error instanceof ApiError ? create.error : null
  const errorsFor = (path: string) => apiError?.forField(path) ?? []

  const submit = (e: FormEvent) => {
    e.preventDefault()
    create.mutate(
      {
        title,
        description,
        mustHave,
        niceToHave,
        minYearsExperience: minYears,
        location,
      },
      { onSuccess: (p) => navigate(`/positions/${p.id}`) },
    )
  }

  // Errors not tied to one field (e.g. a requirement in both lists).
  const generalErrors = apiError?.otherThan([
    'title',
    'description',
    'mustHave',
    'niceToHave',
    'minYearsExperience',
    'location',
  ])

  return (
    <main className="page page-narrow">
      <div>
        <div className="breadcrumb">
          <Link to="/">Positions</Link> / New
        </div>
        <h1>New position</h1>
      </div>

      <Card>
        <form className="form" onSubmit={submit} noValidate>
          <Field label="Title" errors={errorsFor('title')}>
            {(id) => (
              <input
                id={id}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Senior Backend Engineer (NestJS)"
                required
              />
            )}
          </Field>
          <Field
            label="Description"
            errors={errorsFor('description')}
            hint="What the person will do. The AI reads this together with the requirements."
          >
            {(id) => (
              <textarea
                id={id}
                rows={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            )}
          </Field>
          <Field
            label="Must-have requirements"
            errors={errorsFor('mustHave')}
            hint="Press Enter after each one. A candidate missing one of these is not a fit."
          >
            {(id) => (
              <TagInput
                id={id}
                values={mustHave}
                onChange={setMustHave}
                placeholder="e.g. TypeScript"
              />
            )}
          </Field>
          <Field
            label="Nice-to-have"
            errors={errorsFor('niceToHave')}
            hint="These move the score but never the verdict."
          >
            {(id) => (
              <TagInput
                id={id}
                values={niceToHave}
                onChange={setNiceToHave}
                placeholder="e.g. Docker"
              />
            )}
          </Field>
          <div className="form-row">
            <Field
              label="Minimum years of experience"
              errors={errorsFor('minYearsExperience')}
            >
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  max={50}
                  value={minYears}
                  onChange={(e) => setMinYears(Number(e.target.value))}
                />
              )}
            </Field>
            <Field label="Location" errors={errorsFor('location')}>
              {(id) => (
                <input
                  id={id}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              )}
            </Field>
          </div>

          {generalErrors && generalErrors.length > 0 && (
            <ErrorAlert error={new ApiError(400, generalErrors)} />
          )}

          <div className="form-actions">
            <Link to="/" className="btn btn-ghost">
              Cancel
            </Link>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={create.isPending}
            >
              {create.isPending ? 'Creating…' : 'Create position'}
            </button>
          </div>
        </form>
      </Card>
    </main>
  )
}
