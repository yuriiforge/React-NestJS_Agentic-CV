import { useId, useState, type ReactNode } from 'react'

interface FieldProps {
  label: string
  hint?: ReactNode
  errors?: string[]
  children: (id: string) => ReactNode
}

/** A label, the control, a hint and the server's errors for this field. */
export function Field({ label, hint, errors = [], children }: FieldProps) {
  const id = useId()
  return (
    <label
      className={`field${errors.length ? ' field-invalid' : ''}`}
      htmlFor={id}
    >
      <span>{label}</span>
      {children(id)}
      {hint && !errors.length && <small className="hint">{hint}</small>}
      {errors.map((e) => (
        <small key={e} className="error-text">
          {e}
        </small>
      ))}
    </label>
  )
}

/**
 * A list of short strings typed one at a time (skills, requirements):
 * Enter or comma adds one, × removes it. Duplicates are ignored.
 */
export function TagInput({
  id,
  values,
  onChange,
  placeholder,
}: {
  id: string
  values: string[]
  onChange: (values: string[]) => void
  placeholder?: string
}) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const parts = draft
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
    const next = [...values]
    for (const p of parts)
      if (!next.some((v) => v.toLowerCase() === p.toLowerCase())) next.push(p)
    onChange(next)
    setDraft('')
  }
  return (
    <div className="stack" style={{ gap: '0.5rem' }}>
      <input
        id={id}
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault()
            add()
          } else if (e.key === 'Backspace' && !draft && values.length) {
            onChange(values.slice(0, -1))
          }
        }}
        onBlur={add}
      />
      {values.length > 0 && (
        <div className="tags">
          {values.map((v) => (
            <span key={v} className="tag">
              {v}
              <button
                type="button"
                aria-label={`Remove ${v}`}
                onClick={() => onChange(values.filter((x) => x !== v))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
