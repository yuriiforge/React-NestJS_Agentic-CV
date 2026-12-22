import { useEffect, useState } from 'react'
import { api, type HealthResponse } from './api'
import './App.css'

type BackendState =
  | { kind: 'loading' }
  | { kind: 'ok'; health: HealthResponse }
  | { kind: 'error'; message: string }

function App() {
  const [backend, setBackend] = useState<BackendState>({ kind: 'loading' })

  useEffect(() => {
    api
      .health()
      .then((health) => setBackend({ kind: 'ok', health }))
      .catch((err: unknown) =>
        setBackend({
          kind: 'error',
          message: err instanceof Error ? err.message : String(err),
        }),
      )
  }, [])

  return (
    <main className="app">
      <header>
        <h1>Hiring Helper</h1>
        <p className="subtitle">
          Job positions, candidate applications, and AI-assisted screening.
        </p>
      </header>

      <section className="card">
        <h2>Backend</h2>
        {backend.kind === 'loading' && <p>Checking…</p>}
        {backend.kind === 'ok' && (
          <p className="ok">
            Connected to <code>{backend.health.service}</code>
          </p>
        )}
        {backend.kind === 'error' && (
          <p className="error">
            Not reachable ({backend.message}). Is the backend running on port
            3000?
          </p>
        )}
      </section>
    </main>
  )
}

export default App
