import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { accessKey } from '../api/client'
import { fakeApi } from '../test/render'
import { AccessGate } from './AccessGate'

const renderGate = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AccessGate>
        <p>the app</p>
      </AccessGate>
    </QueryClientProvider>,
  )

const meta = (accessKeyRequired: boolean) => ({
  accessKeyRequired,
  llmMode: 'mock',
  model: 'claude-opus-5-5',
})

// The fake server reads the key the client would send from where it keeps it.
const positionsBehindKey = () =>
  accessKey.get() === 'right-key-123'
    ? { body: { items: [], total: 0, limit: 1, offset: 0 } }
    : { status: 401, body: { message: 'Wrong access key' } }

describe('AccessGate', () => {
  afterEach(() => accessKey.clear())

  it('shows the app at once when no key is needed', async () => {
    fakeApi({ 'GET /meta': meta(false) })
    renderGate()
    expect(await screen.findByText('the app')).toBeInTheDocument()
  })

  it('asks for the key, refuses a wrong one, and remembers the right one', async () => {
    fakeApi({
      'GET /meta': meta(true),
      'GET /positions?limit=1': positionsBehindKey,
    })
    renderGate()
    const user = userEvent.setup()

    const input = await screen.findByLabelText('Access key')
    expect(screen.queryByText('the app')).not.toBeInTheDocument()

    await user.type(input, 'wrong-key')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Wrong access key.',
    )
    expect(accessKey.get()).toBeNull()

    await user.clear(input)
    await user.type(input, 'right-key-123')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('the app')).toBeInTheDocument()
    expect(accessKey.get()).toBe('right-key-123')
  })

  it('skips the gate when this browser already has the key', async () => {
    accessKey.set('right-key-123')
    fakeApi({ 'GET /meta': meta(true) })
    renderGate()
    expect(await screen.findByText('the app')).toBeInTheDocument()
  })
})
