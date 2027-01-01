/**
 * API contract between the capture app and the Symfony API (schema_version 1).
 *
 * Describes the JSON exactly as it travels over the wire: snake_case keys, timestamps as
 * ISO 8601 in UTC with milliseconds ("2026-10-22T09:41:10.000Z"), dates without time ("2026-09-28").
 * Examples: ./fixtures/*.json – the backend uses the same files as test expectations.
 *
 * These types are a promise, not a check: TypeScript does not validate responses at runtime.
 * The API module is the only place that touches these shapes; the store gets app models.
 *
 * Only what the capture app uses is here. The endpoints below /api/admin/ (activity, dashboard, pile cards, users, attributes, piles, key figures)
 * are described in admin/src/api/contract.ts, so that a change there does not change the app build.
 */

export type Uuid = string
/** ISO 8601 timestamp in UTC with milliseconds, as Date#toISOString() writes it: "2026-10-22T09:41:10.000Z". */
export type Timestamp = string
/** Calendar date without time, e.g. "2026-09-28". */
export type CalendarDate = string
/** Calendar month without day, e.g. "2026-10". */
export type CalendarMonth = string

// --- Status codes (all endpoints) ---------------------------------------------
// 200 OK
// 401 invite code unknown or revoked → app shows "Kein Zugang" (sitemap)
// 400 malformed request (bug in the app, not a user error)
// 5xx / network error → sync failed, events stay in the local queue
// 413 photo larger than 10 MB, 415 photo is not a JPEG (POST /api/photos only)
// 401 also applies to POST /api/photos and GET /api/photos/{id} (GET: see below).
// The server logs the reason of every 401 (no_cookie, unknown_token, revoked_token); the answer stays the same.

// --- Request headers (every request to /api) ----------------------------------
// Diagnostics only, nothing evaluates them; the server writes them to its request log (one line per request).
// X-App-Build: the build of the app that sends the request.
// X-Request-Id: a random id the app generates per request (crypto.randomUUID()). The app records it with a failed
//   request (client log), the server with the request (request log): same id on both sides = the request arrived;
//   no line on the server = it never did. Optional: older app versions do not send it, the server then logs null.
//   Letters, digits and "-" up to 64 characters; anything else is logged as null.
// X-Pending-Entries, X-Pending-Events, X-Pending-Photos: what the device still has to upload (counts).
// X-Install-Id: the installation id of the app (a UUID, new when the device's data is gone). With it the server keeps one row
//   per device (table "devices": user, label, last request, pending counts, last successful sync or photo upload) for the
//   administration's dashboard card "Länger nicht synchronisiert". Without it (older app versions) or without a valid UUID the
//   server records nothing; the administration sends none.
// X-Oldest-Pending-Age-Min: age in whole minutes of the oldest entry or photo that is only on the device (same basis as the
//   sync reminder); missing = nothing pending. The server stores "now minus age" as the time since which data is only on the device.
// X-Device-Label: a readable device name, determined once at the start, e.g. "SM-A515F, Android 13, Chrome" or "iPhone, iOS 18.6, Safari"
//   (model and system, then the browser; printable ASCII, comma separated, at most 80 characters, the server cuts at 80). May be missing.

// --- POST /api/session ------------------------------------------------------
// Called once when the invite code is entered. Request: { "token": "<the code>" }.
// The server sets the session cookie; every later request is attributed via that cookie,
// so the app never sends a user id itself.

export interface SessionResponse {
  /** Stored on the device. Needed to attribute own pending events before the server sets user_id. */
  user: { id: Uuid; name: string }
}

// --- DELETE /api/session ----------------------------------------------------
// 204, no body. Sets the cookie v29_token expired (same path and attributes as when it was set).
// Needs no sign-in, like POST /api/session. The cookie is shared: signing out of the administration
// signs the app out in the same browser too.

// --- GET /api/snapshot -------------------------------------------------------

export interface Snapshot {
  schema_version: 1
  /** Server time the snapshot was built. Not "last synced" – that is client time after a successful sync. */
  generated_at: Timestamp
  /** Names for "recorded by …", own name included (looked up via the id from the session). Never tokens or revocation state. */
  users: { id: Uuid; name: string }[]
  /** Includes inactive attributes and options: old values must still be displayable. Hidden ones too, see `hidden_attribute_ids`. */
  attributes: Attribute[]
  /**
   * The attributes the group of the requesting user does not see (empty for a group that sees all). The snapshot is the only part that differs
   * between users. The app hides them completely: field, recorded values (inherited ones too), draft input; `hidden_when` keeps working on them.
   * The server enforces nothing, and a value recorded on the device for an attribute that becomes hidden is still synced.
   * A snapshot stored before this field existed has none: the app treats that as [].
   */
  hidden_attribute_ids: Uuid[]
  /** Voided items are not included. */
  timber_items: TimberItem[]
}

export type AttributeType = 'boolean' | 'choice' | 'number' | 'text' | 'date' | 'month' | 'photo'

/** A stem sawn as a whole (no beams) is a beam too; a stem with beams is only a stem. */
export type ItemKind = 'stem' | 'beam'

export interface Attribute {
  id: Uuid
  /** Stable key from the database, null for attributes without a key. */
  key: string | null
  name: string
  description: string
  type: AttributeType
  /** Only set for type "number", otherwise null. */
  unit: string | null
  is_series: boolean
  /** Only true for type "text": a textarea instead of a single line. Missing in a stored snapshot from before: multiline. */
  is_multiline: boolean
  is_inheritable: boolean
  /** Kinds of timber item the attribute is recorded on. Never empty. Only the app applies it; the server accepts any event. */
  applies_to: ItemKind[]
  /** Ids of yes/no attributes: while one of them is "ja" on the item, this attribute is not offered. */
  hidden_when: string[]
  sort_order: number
  active: boolean
  /** Only filled for type "choice", otherwise empty. */
  options: AttributeOption[]
}

export interface AttributeOption {
  id: Uuid
  label: string
  sort_order: number
  active: boolean
}

export interface TimberItem {
  id: Uuid
  /** Set for beams: the timber item they were cut from. */
  parent_id: Uuid | null
  /** Latest tag ("123", beams "123-A"). Without leading zeros, not unique, null if none assigned yet. */
  tag_number: string | null
  /** Split into beams: the app records only notes on it; the server still accepts any event. */
  has_children: boolean
  created_at: Timestamp
  created_by: Uuid
  /**
   * The item's own event with the latest device time (`recorded_at`), voided recordings and the voids themselves included. Events of the
   * stem it was cut from or of its beams do not count; replacing a photo is no event. The server sends it for every item; optional because
   * a snapshot stored before this field existed has none.
   */
  changed?: { at: Timestamp; user_id: Uuid }
  /**
   * Current values keyed by attribute id, as in the server projection timber_item_state:
   * own values plus values inherited from the parent.
   * Always an array, oldest first: series (is_series) carry every recording,
   * all other attributes exactly one (the current value).
   */
  values: Record<Uuid, AttributeValueRecord[]>
}

export interface AttributeValueRecord {
  value: AttributeValue
  recorded_at: Timestamp
  user_id: Uuid
  /** Event that produced this value – target for corrections and voids in the administration. */
  event_id: Uuid
  /**
   * Only for the value of a photo attribute whose file is uploaded: when the photo was taken (the EXIF time of a library photo, else the time
   * of the recording on the device). The snapshot adds it from the photo's row; the administration's gallery shows it, falling back to `recorded_at`.
   */
  taken_at?: Timestamp
}

/** boolean → true/false, choice → option id (never the label), number → number,
 *  text → string, date → CalendarDate, month → CalendarMonth, photo → photo id.
 *  A photo id can be recorded before its file is uploaded: GET /api/photos/{id} answers 404 until then. */
export type AttributeValue = boolean | number | string

// --- POST /api/sync ----------------------------------------------------------

export interface SyncRequest {
  /** In the order they were recorded. Resending is harmless: the server ignores known event ids. */
  events: Event[]
}

export interface SyncResponse {
  /** Includes ids the server already knew. Only these may leave the local queue. */
  accepted_event_ids: Uuid[]
  /**
   * Events the server will never store, one entry per event (kept server-side in rejected_syncs).
   * They leave the queue as well; the app drops the items whose created event is among them.
   */
  rejected: RejectedEvent[]
}

/**
 * tag_already_taken: another item that is not voided already holds the tag (on the server or earlier in the request).
 * - The item was created with that tag (its first tag_assigned in the request) – a duplicate capture.
 *   All events of that item and of its beams in the request are rejected.
 * - Any later tag_assigned (new plaque, corrected typo): only that event is rejected, the item keeps its previous tag.
 *
 * attribute_not_visible: an attribute_recorded for an attribute the user's group does not see (hidden_attribute_ids
 * of the snapshot). Only that event is rejected; the item stays. Events the server stored already are never rejected.
 */
export type RejectedEvent =
  | {
      event_id: Uuid
      timber_item_id: Uuid
      /** The tag that is taken; for beams of a rejected item the tag of that item. */
      tag_number: string
      reason: 'tag_already_taken'
    }
  | {
      event_id: Uuid
      timber_item_id: Uuid
      /** The current tag of the item (from the request or the server); null if it has none. */
      tag_number: string | null
      attribute_id: Uuid
      reason: 'attribute_not_visible'
    }

interface EventBase {
  /** Generated on the device (crypto.randomUUID()). */
  id: Uuid
  schema_version: 1
  timber_item_id: Uuid
  /** Device time. received_at and user_id are set by the server, never sent. */
  recorded_at: Timestamp
}

export type Event =
  | (EventBase & { type: 'created'; data: { parent_id: Uuid | null } })
  | (EventBase & { type: 'tag_assigned'; data: { tag_number: string } })
  | (EventBase & { type: 'voided'; data: Record<string, never> })
  | (EventBase & {
      type: 'attribute_recorded'
      data: { attribute_id: Uuid; value: AttributeValue }
    })
// voided: the app sends it to remove a beam it has already synced (a stem cannot be removed here). The server sets
// reference_id to the created event of the beam. Unknown id or a stem: 400. A beam voided already is accepted, nothing changes.

// --- POST /api/photos --------------------------------------------------------
// multipart/form-data, one JPEG per request. Independent of POST /api/sync: before or after the event that
// records the photo id, and a failed upload never blocks the sync. Repeating an upload of the same id is harmless.
// Status: 201 stored, 200 id already known (nothing changed), 400 malformed, 401, 413 over 10 MB, 415 not a JPEG.
// The file is stored unchanged; compression happens on the device (4032 px long edge, JPEG quality 0.6 on Apple's encoder, 0.85 elsewhere).

/** Form fields; the JPEG itself is the file part "file". */
export interface PhotoUploadFields {
  /** Generated on the device (crypto.randomUUID()); the value recorded for the photo attribute. */
  id: Uuid
  /** The stem or beam the photo was taken for. It does not need to exist on the server yet. */
  timber_item_id: Uuid
  /** Device time of the shot. */
  taken_at: Timestamp
}

export interface PhotoUploadResponse {
  id: Uuid
}

// --- GET /api/photos/{id} ----------------------------------------------------
// The stored JPEG (image/jpeg), only for signed-in users unless the server's switch INSIGHTS_PUBLIC is on.
// 404 while the upload has not arrived and after an administrator has deleted the photo. An administrator can also replace
// the file, so it is not immutable: Cache-Control "private, no-cache" with an ETag, 304 for If-None-Match.

// --- POST /api/diagnostics ---------------------------------------------------
// The app records errors, failed requests and flow steps on the device and sends them by itself (no button, no
// attribute values, invite codes or photo contents). Symfony writes each entry as one line to its own log file.
// Status: 204 stored, 401 not signed in (the app keeps its entries until the next sign-in), 413 more than 100 entries
// or more than 256 KB, 400 malformed. The server truncates strings: message 1,000 characters, context strings 500.

export interface DiagnosticsRequest {
  user_agent: string
  /** At most 100 per request. */
  entries: DiagnosticEntry[]
}

export interface DiagnosticEntry {
  /** Generated on the device (crypto.randomUUID()). */
  id: Uuid
  /** Device time of the first occurrence. */
  at: Timestamp
  level: 'error' | 'warning' | 'info'
  /** Short machine-readable string, e.g. "photo_upload", "request_failed", "sync", "update". */
  kind: string
  message: string
  /** How often the same kind and message occurred while the entry was still unsent (at least 1). */
  count: number
  /** Flat scalar values only; nested values make the request malformed (400). */
  context: Record<string, string | number | boolean | null>
}

// --- GET /api/ping -----------------------------------------------------------
// No login needed.

export interface PingResponse {
  ok: true
}
