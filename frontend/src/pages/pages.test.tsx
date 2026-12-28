import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { application, evaluation, position, ranking } from '../test/fixtures'
import { fakeApi, renderRoute } from '../test/render'
import { ApplicationPage } from './ApplicationPage'
import { ApplyPage } from './ApplyPage'
import { PositionPage } from './PositionPage'

describe('PositionPage (screening dashboard)', () => {
  it('ranks the candidates with their verdict, score and decision', async () => {
    fakeApi({
      'GET /positions/p1': position,
      'GET /positions/p1/screening-runs': { items: [] },
      'GET /positions/p1/ranking?evaluator=single-call-v1': ranking,
    })
    renderRoute('/positions/:positionId', '/positions/p1', <PositionPage />)

    const table = await screen.findByRole('table')
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(within(rows[0]!).getByText('Olena Kovalenko')).toBeInTheDocument()
    expect(within(rows[0]!).getByText('Strong fit')).toBeInTheDocument()
    expect(within(rows[0]!).getByText('86')).toBeInTheDocument()
    expect(within(rows[0]!).getByText('Advanced')).toBeInTheDocument()
    expect(within(rows[1]!).getByText('Not screened')).toBeInTheDocument()
    expect(within(rows[1]!).getByText('Pending')).toBeInTheDocument()
    expect(screen.getByText(/2 applied · 1 screened/)).toBeInTheDocument()
  })

  it('starts a screening run with the chosen evaluator', async () => {
    const { calls } = fakeApi({
      'GET /positions/p1': position,
      'GET /positions/p1/screening-runs': { items: [] },
      'GET /positions/p1/ranking?evaluator=single-call-v1': ranking,
      'GET /positions/p1/ranking?evaluator=agent-v1': { ...ranking, items: [] },
      'POST /positions/p1/screen': () => ({
        status: 202,
        body: { id: 'r1', status: 'running' },
      }),
    })
    renderRoute('/positions/:positionId', '/positions/p1', <PositionPage />)
    const user = userEvent.setup()

    await user.selectOptions(
      await screen.findByLabelText('Evaluator'),
      'agent-v1',
    )
    await user.click(
      screen.getByRole('button', { name: 'Screen all candidates' }),
    )

    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        evaluator: 'agent-v1',
        rescreen: false,
      }),
    )
  })
})

describe('ApplyPage (application form)', () => {
  it('shows the server errors next to their fields', async () => {
    fakeApi({
      'GET /positions/p1': position,
      'POST /positions/p1/applications': () => ({
        status: 400,
        body: {
          message: [
            'email: Invalid email address',
            'skills: Too small: expected array to have >=1 items',
          ],
        },
      }),
    })
    renderRoute(
      '/positions/:positionId/apply',
      '/positions/p1/apply',
      <ApplyPage />,
    )
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Full name'), 'Test Person')
    await user.type(screen.getByLabelText('Email'), 'not-an-email')
    await user.click(screen.getByRole('button', { name: 'Submit application' }))

    expect(await screen.findByText('Invalid email address')).toBeInTheDocument()
    expect(
      screen.getByText('Too small: expected array to have >=1 items'),
    ).toBeInTheDocument()
  })

  it('fills an example, submits it, and offers the recruiter view', async () => {
    const { calls } = fakeApi({
      'GET /positions/p1': position,
      'POST /positions/p1/applications': (body: unknown) => ({
        status: 201,
        body: { ...application, ...(body as object), id: 'a9' },
      }),
    })
    renderRoute(
      '/positions/:positionId/apply',
      '/positions/p1/apply',
      <ApplyPage />,
    )
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('button', { name: 'Fill with an example' }),
    )
    await user.click(screen.getByRole('button', { name: 'Submit application' }))

    expect(
      await screen.findByText('Application submitted.'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Open as recruiter' }),
    ).toHaveAttribute('href', '/applications/a9')
    const sent = calls.find((c) => c.method === 'POST')!.body as {
      skills: string[]
      experience: unknown[]
      phone: unknown
    }
    expect(sent.skills).toEqual(['TypeScript', 'NestJS', 'Docker'])
    expect(sent.experience).toHaveLength(2)
    expect(sent.phone).toBeNull()
  })
})

describe('ApplicationPage (evaluation and decision)', () => {
  const routes = (extra: Record<string, unknown> = {}) => ({
    'GET /applications/a1': application,
    'GET /positions/p1': position,
    'GET /applications/a1/evaluations': { items: [evaluation] },
    'GET /evaluations/e1': evaluation,
    'GET /applications/a1/decisions': { items: [] },
    'GET /audit-events?limit=100&applicationId=a1': {
      items: [],
      total: 0,
      limit: 100,
      offset: 0,
    },
    ...extra,
  })

  it('shows the evidence for each requirement', async () => {
    fakeApi(routes())
    renderRoute(
      '/applications/:applicationId',
      '/applications/a1',
      <ApplicationPage />,
    )

    expect(
      await screen.findByText('Used daily at Fintech Co.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Not mentioned.')).toBeInTheDocument()
    expect(screen.getByText('How do you run migrations?')).toBeInTheDocument()
    expect(screen.getByText('$0.042')).toBeInTheDocument()
  })

  it('records a decision linked to the evaluation on screen', async () => {
    const { calls } = fakeApi(
      routes({
        'POST /applications/a1/decisions': (body: unknown) => ({
          status: 201,
          body: { id: 'd1', applicationId: 'a1', ...(body as object) },
        }),
      }),
    )
    renderRoute(
      '/applications/:applicationId',
      '/applications/a1',
      <ApplicationPage />,
    )
    const user = userEvent.setup()

    await screen.findByText('Used daily at Fintech Co.')
    await user.type(screen.getByLabelText('Reason (optional)'), 'Great fit')
    await user.type(screen.getByLabelText('Your name'), 'Yurii')
    await user.click(screen.getByRole('button', { name: 'Advance' }))

    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        decision: 'advance',
        reason: 'Great fit',
        decidedBy: 'Yurii',
        evaluationId: 'e1',
      }),
    )
    // The name is remembered for the next decision.
    expect(localStorage.getItem('hiring-helper.decided-by')).toBe('Yurii')
  })
})
