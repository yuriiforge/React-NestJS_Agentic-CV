import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { accessKey, ApiError, onUnauthorized, request } from '../api/client'
import { useMeta } from '../api/hooks'

/**
 * A demo deployment is behind one shared access key: ask for it once, keep it
 * in this browser, and ask again if the server ever rejects it.
 */
export function AccessGate({ children }: { children: ReactNode }) {
  const meta = useMeta()
  const client = useQueryClient()
  const [rejected, setRejected] = useState(false)
  const [, rerender] = useState(0)

  useEffect(
    () =>
      onUnauthorized(() => {
        accessKey.clear()
        setRejected(true)
      }),
    [],
  )

  const locked =
    rejected || (meta.data?.accessKeyRequired === true && !accessKey.get())
  if (meta.isPending) return null
  if (!locked) return children

  return (
    <Gate
      wasRejected={rejected}
      onUnlocked={() => {
        setRejected(false)
        rerender((n) => n + 1)
        // Queries that failed with 401 run again with the key.
        void client.resetQueries()
      }}
    />
  )
}

function Gate({
  wasRejected,
  onUnlocked,
}: {
  wasRejected: boolean
  onUnlocked: () => void
}) {
  const [key, setKey] = useState('')
  const [error, setError] = useState<string | null>(
    wasRejected
      ? 'That access key no longer works. Enter the current one.'
      : null,
  )
  const [checking, setChecking] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const value = key.trim()
    if (!value) return
    setChecking(true)
    setError(null)
    accessKey.set(value)
    try {
      // Any protected route tells whether the key is right.
      await request('/positions?limit=1')
      onUnlocked()
    } catch (e) {
      accessKey.clear()
      setError(
        e instanceof ApiError && e.status === 401
          ? 'Wrong access key.'
          : e instanceof Error
            ? e.message
            : String(e),
      )
    } finally {
      setChecking(false)
    }
  }

  return (
    <main className="gate">
      <form className="card gate-card" onSubmit={submit}>
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            HH
          </span>
          Hiring Helper
        </div>
        <h1>Enter the access key</h1>
        <p className="muted">
          This demo is private. The person who shared the link has the key; this
          browser remembers it after the first time.
        </p>
        <label className="field">
          <span>Access key</span>
          <input
            type="password"
            autoComplete="current-password"
            autoFocus
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
        </label>
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}
        <button
          className="btn btn-primary"
          type="submit"
          disabled={checking || !key.trim()}
        >
          {checking ? 'Checking…' : 'Continue'}
        </button>
      </form>
    </main>
  )
}
