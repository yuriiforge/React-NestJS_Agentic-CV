import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'

type Handler = (body: unknown) => { status?: number; body: unknown }

/**
 * A fake backend: "METHOD /path" -> response. Every request is recorded;
 * one nobody scripted fails the test with a clear message.
 */
export function fakeApi(routes: Record<string, Handler | unknown>) {
  const calls: Array<{ method: string; path: string; body: unknown }> = []
  const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    const path = url.replace(/^\/api/, '')
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path, body })
    const key = `${method} ${path}`
    if (!(key in routes)) throw new Error(`Unexpected request: ${key}`)
    const route = routes[key]
    const res =
      typeof route === 'function'
        ? (route as Handler)(body)
        : { status: 200, body: route }
    return new Response(JSON.stringify(res.body), {
      status: res.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fetchMock)
  return { calls }
}

/** Renders one route at the given URL, with a fresh query cache. */
export function renderRoute(path: string, url: string, element: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const router = createMemoryRouter(
    [
      { path, element },
      { path: '*', element: <div>other page</div> },
    ],
    { initialEntries: [url] },
  )
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}
