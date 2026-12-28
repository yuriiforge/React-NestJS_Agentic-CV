import { describe, expect, it, vi } from 'vitest'
import { fakeApi } from '../test/render'
import { accessKey, ApiError, onUnauthorized, query, request } from './client'

describe('ApiError', () => {
  const error = new ApiError(400, [
    'title: Too small: expected at least 1 character',
    'experience.0.startDate: Expected a date as YYYY-MM',
    'niceToHave: A requirement cannot be both must-have and nice-to-have',
    'Something about the whole form',
  ])

  it('gives the messages of one field without its prefix', () => {
    expect(error.forField('title')).toEqual([
      'Too small: expected at least 1 character',
    ])
  })

  it('includes nested fields, keeping their full path', () => {
    expect(error.forField('experience.0.startDate')).toEqual([
      'Expected a date as YYYY-MM',
    ])
    expect(error.forField('experience')).toEqual([
      'experience.0.startDate: Expected a date as YYYY-MM',
    ])
  })

  it('lists the messages that belong to no known field', () => {
    expect(error.otherThan(['title', 'experience', 'niceToHave'])).toEqual([
      'Something about the whole form',
    ])
  })
})

describe('request', () => {
  it('turns a validation answer into an ApiError with every message', async () => {
    fakeApi({
      'POST /positions': () => ({
        status: 400,
        body: { message: ['title: Required', 'mustHave: Too small'] },
      }),
    })
    const error = await request('/positions', {
      method: 'POST',
      body: {},
    }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(400)
    expect((error as ApiError).messages).toEqual([
      'title: Required',
      'mustHave: Too small',
    ])
  })

  it('explains a server that cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed')))
    await expect(request('/positions')).rejects.toMatchObject({
      status: 0,
      messages: ['Cannot reach the server. Is the backend running?'],
    })
  })

  it('sends the access key and reports a rejected one', async () => {
    const { calls } = fakeApi({
      'GET /positions': () => ({
        status: 401,
        body: { message: 'Access key required' },
      }),
    })
    const fetchMock = vi.mocked(fetch)
    const listener = vi.fn()
    const stop = onUnauthorized(listener)
    accessKey.set('secret')

    await expect(request('/positions')).rejects.toBeInstanceOf(ApiError)
    expect(listener).toHaveBeenCalledOnce()
    expect(calls).toHaveLength(1)
    const headers = fetchMock.mock.calls[0]![1]!.headers as Record<
      string,
      string
    >
    expect(headers['X-Access-Key']).toBe('secret')
    stop()
  })
})

describe('query', () => {
  it('keeps only defined values', () => {
    expect(query({ a: 1, b: undefined, c: '', d: 'x y' })).toBe('?a=1&d=x+y')
    expect(query({ a: undefined })).toBe('')
  })
})
