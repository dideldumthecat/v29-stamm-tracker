import { afterEach, describe, expect, it, vi } from 'vitest'

describe('real API client', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('sends the app build with every request', async () => {
    vi.stubEnv('VITE_API', '')
    const fetchMock = vi.fn(async () => Response.json({ accepted_event_ids: [], rejected: [] }))
    vi.stubGlobal('fetch', fetchMock)
    const { api } = await import('@/api/client')

    await api.sync([])
    await api.loadSnapshot()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    for (const [, init] of fetchMock.mock.calls as unknown as [string, RequestInit][]) {
      expect((init.headers as Record<string, string>)['X-App-Build']).toMatch(/^[0-9a-f]{8}$/)
    }
  })
})

describe('pending counts', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('sends the registered counts with every request, and none before that', async () => {
    vi.stubEnv('VITE_API', '')
    const fetchMock = vi.fn(async () => Response.json({ accepted_event_ids: [], rejected: [] }))
    vi.stubGlobal('fetch', fetchMock)
    const { api, setPendingCounts } = await import('@/api/client')
    const headersOfCall = (index: number) =>
      (fetchMock.mock.calls[index] as unknown as [string, RequestInit])[1].headers as Record<
        string,
        string
      >

    await api.loadSnapshot()
    setPendingCounts(() => ({ entries: 3, events: 5, photos: 0, times: [] }))
    await api.sync([])

    expect(headersOfCall(0)).not.toHaveProperty('X-Pending-Entries')
    expect(headersOfCall(1)).toMatchObject({
      'X-Pending-Entries': '3',
      'X-Pending-Events': '5',
      'X-Pending-Photos': '0',
      'Content-Type': 'application/json',
    })
  })
})

describe('device headers', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.resetModules()
    vi.useRealTimers()
  })

  async function headersOfRequest(setup: (client: typeof import('@/api/client')) => void) {
    vi.stubEnv('VITE_API', '')
    const fetchMock = vi.fn(async () => Response.json({ accepted_event_ids: [], rejected: [] }))
    vi.stubGlobal('fetch', fetchMock)
    const client = await import('@/api/client')
    setup(client)
    await client.api.loadSnapshot()
    return (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<
      string,
      string
    >
  }

  it('sends installation id, label and the age of the oldest pending entry in minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-06T12:00:00Z'))

    const headers = await headersOfRequest(({ setDevice, setPendingCounts }) => {
      setDevice({
        installId: '5b0e3a1c-7d2f-4c8e-9a41-0f6d2b7c3e11',
        label: 'iPhone, iOS 18.6, Safari',
      })
      setPendingCounts(() => ({
        entries: 2,
        events: 2,
        photos: 1,
        times: ['2026-12-06T10:30:30.000Z', '2026-12-05T11:00:00.000Z', 'garbage'],
      }))
    })

    expect(headers).toMatchObject({
      'X-Install-Id': '5b0e3a1c-7d2f-4c8e-9a41-0f6d2b7c3e11',
      'X-Device-Label': 'iPhone, iOS 18.6, Safari',
      'X-Oldest-Pending-Age-Min': '1500',
    })
  })

  it('sends no age when nothing is pending and no device headers before the device is known', async () => {
    const headers = await headersOfRequest(({ setPendingCounts }) =>
      setPendingCounts(() => ({ entries: 0, events: 0, photos: 0, times: [] })),
    )

    expect(headers).toHaveProperty('X-Pending-Entries', '0')
    expect(headers).not.toHaveProperty('X-Oldest-Pending-Age-Min')
    expect(headers).not.toHaveProperty('X-Install-Id')
    expect(headers).not.toHaveProperty('X-Device-Label')
  })
})

describe('failed requests in the diagnostics', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  // Recording is fire-and-forget, so wait until the entry is in the buffer.
  async function entryNamed(message: string) {
    const { loadDiagnostics } = await import('@/persistence/database')
    return vi.waitFor(async () => {
      const entry = (await loadDiagnostics()).find((candidate) => candidate.message === message)
      expect(entry).toBeDefined()
      return entry!
    })
  }

  it('keeps the first 500 characters of an error response that is not JSON', async () => {
    vi.stubEnv('VITE_API', '')
    const html = '<!DOCTYPE html>' + 'x'.repeat(2000)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(html, { status: 400 })),
    )
    const { api, ApiError } = await import('@/api/client')

    await expect(api.loadSnapshot()).rejects.toBeInstanceOf(ApiError)

    const entry = await entryNamed('GET /api/snapshot failed (400)')
    expect(entry).toMatchObject({ level: 'error', kind: 'request_failed' })
    expect(entry.context.body_start).toBe(html.slice(0, 500))
    expect(entry.context.path).toBe('/api/snapshot')
    expect(typeof entry.context.duration_ms).toBe('number')
  })

  it('treats an answer from Symfony as a warning and a stop by the user as info', async () => {
    vi.stubEnv('VITE_API', '')
    const fetchMock = vi.fn(async () => Response.json({ detail: 'nope' }, { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)
    const { api } = await import('@/api/client')
    await expect(api.sync([])).rejects.toThrow('nope')
    const unauthorized = await entryNamed('POST /api/sync failed (401)')
    expect(unauthorized.level).toBe('warning')
    expect(unauthorized.context).not.toHaveProperty('body_start')

    fetchMock.mockRejectedValue(new TypeError('Load failed'))
    const controller = new AbortController()
    controller.abort()
    await expect(api.sync([], controller.signal)).rejects.toThrow()
    expect((await entryNamed('POST /api/sync failed (stopped)')).level).toBe('info')

    await expect(
      api.sync([], AbortSignal.abort(new DOMException('t', 'TimeoutError'))),
    ).rejects.toThrow()
    expect((await entryNamed('POST /api/sync failed (timeout)')).level).toBe('warning')
  })

  it('does not record a failing diagnostics report', async () => {
    vi.stubEnv('VITE_API', '')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>', { status: 502 })),
    )
    const { api } = await import('@/api/client')
    const { loadDiagnostics } = await import('@/persistence/database')
    const before = (await loadDiagnostics()).length

    await expect(api.sendDiagnostics({ user_agent: 'x', entries: [] })).rejects.toThrow()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(await loadDiagnostics()).toHaveLength(before)
  })

  it('sends the report with keepalive when asked to', async () => {
    vi.stubEnv('VITE_API', '')
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    const { api } = await import('@/api/client')

    await expect(
      api.sendDiagnostics({ user_agent: 'x', entries: [] }, true),
    ).resolves.toBeUndefined()
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect([url, init.keepalive]).toEqual(['/api/diagnostics', true])
  })
})

describe('request id and failure context', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.resetModules()
    vi.restoreAllMocks()
  })

  const headersOfCall = (fetchMock: ReturnType<typeof vi.fn>, index: number) =>
    (fetchMock.mock.calls[index] as unknown as [string, RequestInit])[1].headers as Record<
      string,
      string
    >

  it('sends a new random X-Request-Id with every request', async () => {
    vi.stubEnv('VITE_API', '')
    const fetchMock = vi.fn(async () => Response.json({}))
    vi.stubGlobal('fetch', fetchMock)
    const { api } = await import('@/api/client')

    await api.loadSnapshot()
    await api.loadSnapshot()

    const [first, second] = [0, 1].map((index) => headersOfCall(fetchMock, index)['X-Request-Id'])
    expect(first).toMatch(/^[0-9a-f-]{36}$/)
    expect(second).not.toBe(first)
  })

  it('puts the request id, the last success and a stay in the background on a failure', async () => {
    vi.stubEnv('VITE_API', '')
    const fetchMock = vi.fn(async () => Response.json({}))
    vi.stubGlobal('fetch', fetchMock)
    const { api, ApiError, failureTrace } = await import('@/api/client')

    await api.loadSnapshot()
    const success = Date.now()
    // The app goes to the background while the request is on its way, and the network is gone.
    fetchMock.mockImplementationOnce(async () => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
      document.dispatchEvent(new Event('visibilitychange'))
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
      document.dispatchEvent(new Event('visibilitychange'))
      throw new TypeError('Failed to fetch')
    })
    const error = await api.loadSnapshot().catch((thrown) => thrown)

    expect(error).toBeInstanceOf(ApiError)
    expect(failureTrace(error)).toEqual({
      request_id: headersOfCall(fetchMock, 1)['X-Request-Id'],
      hidden_during_request: true,
      last_success_at: expect.any(String),
    })
    expect(Date.parse(failureTrace(error).last_success_at!)).toBeGreaterThanOrEqual(success - 1000)
  })

  it('says visible and no earlier success when neither happened', async () => {
    vi.stubEnv('VITE_API', '')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>', { status: 502 })),
    )
    const { api, failureTrace } = await import('@/api/client')

    const error = await api.loadSnapshot().catch((thrown) => thrown)

    expect(failureTrace(error)).toMatchObject({
      hidden_during_request: false,
      last_success_at: null,
    })
  })
})
