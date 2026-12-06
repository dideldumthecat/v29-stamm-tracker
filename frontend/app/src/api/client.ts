/**
 * The only module that talks to the server. VITE_API=fake (dev server and tests, see .env.development and .env.test)
 * swaps in the fixtures and a sync that accepts everything, so the app runs without the backend.
 */
import type {
  DiagnosticsRequest,
  Event,
  PhotoUploadFields,
  PhotoUploadResponse,
  SessionResponse,
  Snapshot,
  SyncResponse,
} from '@v29/shared/contract'
// JSON imports are typed loosely (type: string instead of 'choice' | …), hence the casts.
import snapshotFixture from '@v29/shared/fixtures/snapshot.json'
import sessionFixture from '@v29/shared/fixtures/session-response.json'
import { APP_BUILD } from '@/config/constants'
import { record } from '@/diagnostics/record'
import { oldestAgeMinutes } from '@/utils/syncReminder'

export type User = SessionResponse['user']

/** What a request knows about itself, for the diagnostics of a failure. */
export interface RequestTrace {
  /** Header X-Request-Id: finds the request's line in the server log (a missing line: it never arrived). */
  requestId: string
  /** The app was in the background (screen off, other app) at some point during the request. */
  hiddenDuringRequest: boolean
}

/** Any failed request. status 0 = no connection; otherwise the HTTP status (see contract.ts). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** The first 500 characters of an error response that is not JSON (a web server's page, not Symfony's), for the diagnostics. */
    readonly bodyStart?: string,
    /** Not set by the fake API. */
    readonly trace?: RequestTrace,
  ) {
    super(message)
  }
}

/** A photo as it waits on the device. */
export interface PhotoUpload extends PhotoUploadFields {
  blob: Blob
}

/** What is not yet synced (headers X-Pending-*, X-Oldest-Pending-Age-Min); `times` as in the sync reminder. The store registers where it comes from. */
type PendingCounts = { entries: number; events: number; photos: number; times: string[] }
let pendingCounts: (() => PendingCounts) | undefined

export function setPendingCounts(counts: (() => PendingCounts) | undefined) {
  pendingCounts = counts
}

// Which installation sends the requests (headers X-Install-Id, X-Device-Label); set once at the start, see device.ts.
let device: { installId: string; label: string } | undefined

export function setDevice(value: typeof device) {
  device = value
}

// When the last request to the API got a successful answer; in memory only, for the diagnostics of the next failure.
let lastSuccessAt: string | null = null

function diagnosticHeaders(requestId: string): Record<string, string> {
  const pending = pendingCounts?.()
  const age = pending ? oldestAgeMinutes(pending.times) : null
  return {
    'X-App-Build': APP_BUILD,
    'X-Request-Id': requestId,
    ...(pending && {
      'X-Pending-Entries': String(pending.entries),
      'X-Pending-Events': String(pending.events),
      'X-Pending-Photos': String(pending.photos),
      ...(age !== null && { 'X-Oldest-Pending-Age-Min': String(age) }),
    }),
    ...(device && { 'X-Install-Id': device.installId, 'X-Device-Label': device.label }),
  }
}

/**
 * `body` is sent as JSON, a FormData as multipart. An aborted `signal` (cancel, timeout) ends up as status 0 like
 * any lost connection; the caller knows whether it aborted. `keepalive` lets the request outlive the page.
 */
async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
  keepalive = false,
): Promise<T> {
  const requestId = crypto.randomUUID()
  let hidden = document.visibilityState === 'hidden'
  const onVisibilityChange = () => (hidden ||= document.visibilityState === 'hidden')
  document.addEventListener('visibilitychange', onVisibilityChange)
  const trace = (): RequestTrace => ({ requestId, hiddenDuringRequest: hidden })
  let response: Response
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers:
        body === undefined || body instanceof FormData
          ? diagnosticHeaders(requestId)
          : { ...diagnosticHeaders(requestId), 'Content-Type': 'application/json' },
      body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
      signal,
      keepalive,
    })
  } catch (error) {
    throw new ApiError(0, String(error), undefined, trace())
  } finally {
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
  if (response.ok) {
    lastSuccessAt = new Date().toISOString()
  } else {
    // Symfony answers errors as problem details: { "detail": "…" }.
    const text = await response.text().catch(() => '')
    let problem: { detail?: string } | null = null
    try {
      problem = JSON.parse(text)
    } catch {
      // Not JSON: something in front of Symfony answered.
    }
    throw new ApiError(
      response.status,
      problem?.detail ?? response.statusText,
      problem ? undefined : text.slice(0, 500),
      trace(),
    )
  }
  return (response.status === 204 ? undefined : response.json()) as Promise<T>
}

/** The context every failed request gets, whichever entry reports it (request_failed, Sync failed, photo upload). */
export function failureTrace(error: ApiError) {
  return {
    request_id: error.trace?.requestId,
    hidden_during_request: error.trace?.hiddenDuringRequest,
    last_success_at: lastSuccessAt,
  }
}

/**
 * What a failed request means for the diagnostics. Only a stop by the user is harmless; running into the timeout
 * is not. Symfony's own answers (JSON) to a request the app got wrong are warnings, anything else an error.
 */
export function describeFailure(error: ApiError, signal?: AbortSignal) {
  const timedOut =
    !!signal?.aborted && (signal.reason as Error | undefined)?.name === 'TimeoutError'
  const stopped = !!signal?.aborted && !timedOut
  const outcome = stopped
    ? 'stopped'
    : timedOut
      ? 'timeout'
      : error.status === 0
        ? 'no connection'
        : String(error.status)
  const isSymfonyAnswer = error.bodyStart === undefined && error.status > 0 && error.status < 500
  return {
    outcome,
    level: stopped ? 'info' : error.status === 0 || isSymfonyAnswer ? 'warning' : 'error',
    context: {
      status: error.status,
      reason: error.status === 0 ? error.message : undefined,
      body_start: error.bodyStart,
      ...failureTrace(error),
    },
  } as const
}

/** Records a failed request; the request itself is the real or the fake one. */
async function tracked<T>(
  method: string,
  path: string,
  call: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const started = performance.now()
  try {
    return await call()
  } catch (error) {
    if (error instanceof ApiError) {
      const { outcome, level, context } = describeFailure(error, signal)
      void record(level, 'request_failed', `${method} /api/${path} failed (${outcome})`, {
        ...context,
        path: `/api/${path}`,
        duration_ms: Math.round(performance.now() - started),
      })
    }
    throw error
  }
}

const real = {
  redeemInvite: (token: string) => request<SessionResponse>('POST', 'session', { token }),
  loadSnapshot: (signal?: AbortSignal) => request<Snapshot>('GET', 'snapshot', undefined, signal),
  sync: (events: Event[], signal?: AbortSignal) =>
    request<SyncResponse>('POST', 'sync', { events }, signal),
  /** Resolves on 201 and 200 (already known); any other status throws ApiError. */
  uploadPhoto: async (photo: PhotoUpload, signal?: AbortSignal) => {
    const form = new FormData()
    form.append('id', photo.id)
    form.append('timber_item_id', photo.timber_item_id)
    form.append('taken_at', photo.taken_at)
    form.append('file', photo.blob, `${photo.id}.jpg`)
    await request<PhotoUploadResponse>('POST', 'photos', form, signal)
  },
  /** Never logged itself: a failing report must not produce another one. */
  sendDiagnostics: (report: DiagnosticsRequest, keepalive = false) =>
    request<void>('POST', 'diagnostics', report, undefined, keepalive),
  /** State of a device that has never synced. */
  initialSnapshot: (): Snapshot => ({
    schema_version: 1,
    generated_at: new Date(0).toISOString(),
    users: [],
    attributes: [],
    hidden_attribute_ids: [],
    timber_items: [],
  }),
  initialUser: (): User | null => null,
}

const FAKE_UPLOAD_MS = 600

// Test hook: localStorage "fake-api" = "signed-out" starts without a user and answers 401 until the next sign-in.
const isSignedOut = () => localStorage.getItem('fake-api') === 'signed-out'
const signedIn = () => {
  if (isSignedOut()) {
    throw new ApiError(401, 'Unknown or revoked invite link.')
  }
}

// The type inferred from the JSON (empty arrays as never[], optional keys per item) does not overlap Snapshot enough for a direct cast.
const fixtureSnapshot = snapshotFixture as unknown as Snapshot

// Beams the fake server has been told to void; in localStorage, so a reload (which downloads again) keeps them away.
const voidedIds = () => new Set<string>(JSON.parse(localStorage.getItem('fake-api-voided') ?? '[]'))

// structuredClone: callers may mutate the result, the imported fixture must stay as it is.
const fake: typeof real = {
  redeemInvite: async () => {
    localStorage.removeItem('fake-api')
    return structuredClone(sessionFixture)
  },
  // The fixture: events "synced" here are accepted and then gone, except voids, which hide the fixture's beams.
  loadSnapshot: async () => {
    signedIn()
    const snapshot = structuredClone(fixtureSnapshot)
    // Test hook: localStorage "fake-api-extra" = {"attributes": [...], "timber_items": [...], "hidden_attribute_ids": [...]} adds to the fixture (what the shared fixture lacks).
    const extra = JSON.parse(localStorage.getItem('fake-api-extra') ?? '{}')
    snapshot.attributes.push(...(extra.attributes ?? []))
    snapshot.timber_items.push(...(extra.timber_items ?? []))
    snapshot.hidden_attribute_ids.push(...(extra.hidden_attribute_ids ?? []))
    const voided = voidedIds()
    snapshot.timber_items = snapshot.timber_items.filter((item) => !voided.has(item.id))
    for (const stem of snapshot.timber_items) {
      stem.has_children &&= snapshot.timber_items.some((item) => item.parent_id === stem.id)
    }
    return snapshot
  },
  // Slow on purpose: the progress bar must be visible (and cancellable) in the tests.
  // Test hook: localStorage "fake-api-hold-photos" = "1" never finishes an upload by itself (only stopping ends it),
  // so a test can stop a sync while a photo is certainly still on its way.
  uploadPhoto: async (_photo, signal) => {
    signedIn()
    const hold = localStorage.getItem('fake-api-hold-photos') === '1'
    await new Promise<void>((resolve, reject) => {
      const timer = hold ? undefined : setTimeout(resolve, FAKE_UPLOAD_MS)
      signal?.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(new ApiError(0, 'aborted'))
      })
    })
  },
  sync: async (events) => {
    signedIn()
    const voided = voidedIds()
    events
      .filter((event) => event.type === 'voided')
      .forEach((event) => voided.add(event.timber_item_id))
    localStorage.setItem('fake-api-voided', JSON.stringify([...voided]))
    return { accepted_event_ids: events.map((event) => event.id), rejected: [] }
  },
  // Accepts everything; the reports stay in localStorage for the end-to-end tests to read.
  sendDiagnostics: async (report) => {
    const sent = JSON.parse(localStorage.getItem('fake-api-diagnostics') ?? '[]')
    localStorage.setItem('fake-api-diagnostics', JSON.stringify([...sent, ...report.entries]))
  },
  // A fresh device starts with the fixture, so screens and tests have data without a sync.
  initialSnapshot: () => structuredClone(fixtureSnapshot),
  initialUser: () => (isSignedOut() ? null : { ...sessionFixture.user }),
}

const impl = import.meta.env.VITE_API === 'fake' ? fake : real

// Failed requests are recorded here for both implementations. Photos report themselves in the store (with their
// size, attempt and origin), diagnostics never.
export const api: typeof real = {
  ...impl,
  redeemInvite: (token) => tracked('POST', 'session', () => impl.redeemInvite(token)),
  loadSnapshot: (signal) => tracked('GET', 'snapshot', () => impl.loadSnapshot(signal), signal),
  sync: (events, signal) => tracked('POST', 'sync', () => impl.sync(events, signal), signal),
}
