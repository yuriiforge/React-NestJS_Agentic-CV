/**
 * The one place the UI talks to the backend. Everything is under /api: in
 * development Vite forwards it to NestJS, in production the API serves the UI
 * itself, so the browser always sees one origin (no CORS).
 */

/** An error answer from the API, with its messages ready to show. */
export class ApiError extends Error {
  readonly status: number
  /** Validation errors come as one message per field, e.g. "title: Too small". */
  readonly messages: string[]

  constructor(status: number, messages: string[]) {
    super(messages.join('\n') || `Request failed (${status})`)
    this.name = 'ApiError'
    this.status = status
    this.messages = messages
  }

  /**
   * Messages about one field (or anything inside it: "experience.0.title"),
   * without the field prefix of the top-level field itself.
   */
  forField(path: string): string[] {
    return this.messages
      .filter((m) => belongsTo(m, path))
      .map((m) =>
        m.slice(m.startsWith(`${path}:`) ? path.length + 1 : 0).trim(),
      )
  }

  /** Messages about none of these fields: show them above the submit button. */
  otherThan(paths: string[]): string[] {
    return this.messages.filter((m) => !paths.some((p) => belongsTo(m, p)))
  }
}

const belongsTo = (message: string, path: string) =>
  message.startsWith(`${path}:`) || message.startsWith(`${path}.`)

const ACCESS_KEY_STORAGE = 'hiring-helper.access-key'

/** The demo access key, if the server asks for one (see the access gate). */
export const accessKey = {
  get: () => localStorage.getItem(ACCESS_KEY_STORAGE),
  set: (key: string) => localStorage.setItem(ACCESS_KEY_STORAGE, key),
  clear: () => localStorage.removeItem(ACCESS_KEY_STORAGE),
}

/** Listeners told when the server rejects the access key (to show the gate). */
const unauthorizedListeners = new Set<() => void>()
export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener)
  return () => unauthorizedListeners.delete(listener)
}

function messagesOf(body: unknown, status: number): string[] {
  const message = (body as { message?: unknown } | null)?.message
  if (Array.isArray(message)) return message.map(String)
  if (typeof message === 'string') return [message]
  return [`Request failed (${status})`]
}

export async function request<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (init.body !== undefined) headers['Content-Type'] = 'application/json'
  const key = accessKey.get()
  if (key) headers['X-Access-Key'] = key

  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
  } catch {
    throw new ApiError(0, ['Cannot reach the server. Is the backend running?'])
  }

  const text = await res.text()
  const body: unknown = text ? JSON.parse(text) : null
  if (!res.ok) {
    if (res.status === 401) unauthorizedListeners.forEach((l) => l())
    throw new ApiError(res.status, messagesOf(body, res.status))
  }
  return body as T
}

/** A query string from the defined values only. */
export function query(params: Record<string, string | number | undefined>) {
  const entries = Object.entries(params).filter(
    (e): e is [string, string | number] => e[1] !== undefined && e[1] !== '',
  )
  return entries.length
    ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)]))}`
    : ''
}
