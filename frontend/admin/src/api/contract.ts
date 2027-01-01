/**
 * API contract of the administration (everything below /api/admin/ and /api/insights/): requests and responses only the administration uses.
 * The capture app never imports this file, so a change here does not change the app build (see "Build-Kennung" in frontend/CLAUDE.md).
 * Shared building blocks (Uuid, Attribute, ItemKind, …) and the rules for the whole API (status codes, JSON format) are in
 * shared/contract.ts. Examples: shared/fixtures/*.json – the backend uses the same files as test expectations.
 */
import type { Attribute, AttributeType, ItemKind, Timestamp, Uuid } from '@v29/shared/contract'

// --- Access -------------------------------------------------------------------
// /api/admin/ (settings): always the role admin or superadmin.
// /api/insights/ (read-only pages): the server's feature switch INSIGHTS_PUBLIC decides.
//   Off: the same rule and status codes as /api/admin/.
//   On: open to everybody. An administrator (valid cookie, role admin or superadmin) gets the full view; everybody else - no cookie,
//   an unknown or revoked one, the role user - is a visitor and gets the visitor view, never a 401 or 403. In the visitor view no
//   personal name or user id appears: wherever an answer carries one, it carries the id and name of the user's group instead, in the
//   same shape. GET /api/photos/{id} is then open to everybody too; POST /api/photos always needs a sign-in.
//   Visitors only: at most 120 requests per minute and IP address below /api/insights/, above that 429 with `Retry-After`
//   (seconds) and the usual error format. Their answers may be up to 5 minutes old (filtered and paged activity is not).
//
// GET /api/insights/snapshot: Snapshot of shared/contract.ts with hidden_attribute_ids always [] (the administration shows every
// attribute). For visitors `users` lists the groups that have users, by name, and `created_by` and `user_id` are group ids.

// --- GET /api/admin/me -------------------------------------------------------
// The administration's sign-in check. Everything below /api/admin/ needs the role admin or superadmin:
// 401 without a cookie or with an unknown or revoked one, 403 for the role user (checked centrally,
// the endpoints do not repeat it). Used by the administration only.

export type UserRole = 'user' | 'admin' | 'superadmin'

export interface AdminMeResponse {
  user: { id: Uuid; name: string; role: UserRole }
}

// --- POST /api/admin/photos/{id} ---------------------------------------------
// Replaces the file of an uploaded photo. multipart/form-data with the file part "file": a JPEG, compressed in the browser like
// in the app (which also drops the metadata). Same limits as POST /api/photos. The id stays; no event is written.
// Status: 204, 400 malformed, 404 unknown, not uploaded yet or deleted, 413 over 10 MB, 415 not a JPEG.

// --- DELETE /api/admin/photos/{id} -------------------------------------------
// Appends a voided event by the signed-in administrator for every current assignment of the photo and removes the file.
// A later upload of the same id is answered with 200 and does not restore it. Status: 204, 404 like above.

// --- GET /api/session --------------------------------------------------------
// Who is signed in to the administration and whether visitors may read, asked on page load. Needs no sign-in and is always 200:
// `user` is null without a cookie, with an unknown or revoked one and for the role user. Not cacheable. Used by the administration only.

export interface SessionStateResponse {
  user: AdminMeResponse['user'] | null
  /** The feature switch INSIGHTS_PUBLIC: the read-only pages and /api/insights/ are open without a sign-in. */
  insights_public: boolean
}

// --- GET /api/insights/activity ----------------------------------------------
// Who recorded what and when, newest first. Query (all optional): from=YYYY-MM-DD, to=YYYY-MM-DD (days in German time,
// both inclusive), user=<uuid> or several, separated by commas (an entry matches if it is from any of them),
// tags=parts separated by commas: a number (104) or a range (100-120) as for --range of the console commands, which also matches the
// beams of the stems, or a beam tag (104-A, also 104a or 104A, any case, leading zeros allowed), which matches only that beam,
// e.g. 100-120,104-A, before=<next_cursor of the previous page>. A malformed filter is a 400.
// For visitors "user" means the group throughout: entries[].user, users and totals.users are groups, runs are formed per group,
// and the filter user= takes group ids (a user id matches nothing).
// An entry is a run of events from one person whose arrival times are less than a second apart (one sync, or
// one console command), never split across pages. With a tag filter an entry keeps only the matching items;
// event_count counts those. entries_unfiltered counts without from, to, user and tags. Fixture: fixtures/activity-response.json.

export interface ActivityResponse {
  /** Newest first, at most 50. */
  entries: ActivityEntry[]
  /** For "Ältere laden"; null = no more. */
  next_cursor: string | null
  /** All entries without any filter, formed like those of `totals.entries`; the same on every page. For "12 von 248 Einträgen". */
  entries_unfiltered: number
  /** Over the whole filter, not just this page. */
  totals: { entries: number; events: number; photos: number; users: number }
  /** Everyone with events, regardless of the filter: for the person menu. */
  users: { id: Uuid; name: string }[]
}

export interface ActivityEntry {
  /** The entry's first event. */
  id: Uuid
  /** Arrival of the first event at the server. */
  received_at: Timestamp
  user: { id: Uuid; name: string }
  /** Earliest and latest device time of the entry (a console command writes its own instant). */
  recorded_from: Timestamp
  recorded_to: Timestamp
  event_count: number
  /** One per stem or beam, a stem before its beams, otherwise in the order the events came in. */
  items: ActivityItem[]
}

export interface ActivityItem {
  timber_item_id: Uuid
  /** Current tag: "104", "104-C"; "ohne Kennung" if it has none. */
  label: string
  /** One per event, in the order they were recorded. */
  changes: ActivityChange[]
}

export interface ActivityChange {
  kind: 'created' | 'value' | 'photo' | 'photo_removed' | 'tag' | 'voided' | 'restored'
  /**
   * Column "Merkmal", ready to show. By case: created → "Stamm" or "Balken" (a beam has a stem above it); tag → "Kennung";
   * value or photo → the attribute's name (inactive ones too); voided or restored → the name of what it affects, in the same words
   * ("Stamm"/"Balken" for the whole item, "Kennung", an attribute's name), "Ereignis" if that event cannot be found.
   * photo_removed (a voided event that refers to the recording of one photo, e.g. after app:photo:move) → the name of the photo attribute.
   */
  name: string
  /**
   * Column "Wert", ready to show, without a count. By case: created → "angelegt"; tag → the number, "104"; value → the value as in the export;
   * photo → "hinzugefügt"; photo_removed → "entfernt"; voided → "storniert"; restored → "wiederhergestellt".
   */
  value: string
  recorded_at: Timestamp
}

// --- GET /api/insights/timber-items/{id}/key-figures -------------------------
// Round wood, sawn timber and yield of a stem or beam, calculated on the server with the same formulas as the export.
// Which figures: an unsawn stem → round_wood; a sawn stem (with beams or sawn whole) → round_wood, sawn_timber, yield;
// a beam → sawn_timber (its own volume). Status: 404 if the item does not exist or is voided. Fixture: fixtures/key-figures-response.json.

export interface KeyFiguresResponse {
  figures: KeyFigure[]
}

export interface KeyFigure {
  key: 'diameter_class' | 'round_wood' | 'sawn_timber' | 'yield'
  /** "Mittendurchmesser", "Rundholz", "Schnittholz", "Ausbeute" */
  label: string
  /** fm (round wood) or m³ (sawn timber; 1 fm = 1 m³), the share 0–1 for the yield, or `from_cm` of the diameter class (a stem only, last figure, every stem has it; the class 32–33 cm is 32); null = not calculable. */
  value: number | null
  unit: 'fm' | 'm³' | '%' | 'cm'
  /** The small line under the value, e.g. "aus 40 × 39 cm und 4,10 m"; with value null it says what is missing. */
  source: string
  /** "π ÷ 4 × Durchmesser groß × Durchmesser klein × Länge" (attribute names as in the database) */
  formula: string
  /** "0,785 × 0,40 m × 0,39 m × 4,10 m"; null if value is null. */
  inserted: string | null
  /** Remark under the result, e.g. "Vorläufige Formel: Durchmesser mit Rinde, kein Abzug." */
  note: string | null
}

// --- GET /api/insights/dashboard ---------------------------------------------

// GET /api/insights/dashboard – see "Access". Visitors get no alert sections.
export interface DashboardResponse {
  /** Server time of the newest event (received_at) or photo upload (uploaded_at), whichever is later; null = neither */
  last_sync_at: string | null
  /** In display order; today the alerts "unsynced_devices" and "missing_mid_diameter" (each only if it has a hit, always first, in this order), then "round_wood", "weekly_stems", "sawn_timber", "weekly_beams" and "stems_by_diameter". Later work steps (sorting …) come as further sections – the administration renders sections generically, without knowing their keys */
  sections: DashboardSection[]
}

/** The type says how the administration renders a section; within a type it knows no key. */
export type DashboardSection =
  DashboardAlertSection | DashboardCardsSection | DashboardDiameterSection | DashboardWeeksSection

/**
 * An alert: something to look after, drawn as a red card at the top, without a section heading, one per kind in a row of its own.
 * Missing from the answer if there is no hit. Every kind adds its content to this frame.
 */
export type DashboardAlertSection =
  DashboardUnsyncedDevicesSection | DashboardMissingMidDiameterSection

interface DashboardAlertBase {
  type: string
  key: string
  /** The title of the card, "Länger nicht synchronisiert" */
  label: string
  /** The grey line below the title */
  description: string
}

/**
 * Devices on which data has been only on the phone for more than 24 hours (the oldest unsynced entry or photo,
 * as the app reports it with every request, see X-Oldest-Pending-Age-Min in frontend/shared/contract.ts). Example: fixtures/dashboard-unsynced-devices.json
 */
export interface DashboardUnsyncedDevicesSection extends DashboardAlertBase {
  type: 'unsynced_devices'
  /** Users by their oldest unsynced entry, the oldest first; only their overdue devices, ordered the same way */
  users: { name: string; devices: UnsyncedDevice[] }[]
}

/**
 * "Mittendurchmesser fehlt": the stems that the table "Stämme nach Mittendurchmesser" counts as "ohne Durchmesser" (processed, without any diameter).
 * Example: fixtures/dashboard-missing-mid-diameter.json
 */
export interface DashboardMissingMidDiameterSection extends DashboardAlertBase {
  type: 'missing_mid_diameter'
  /** All of them, by tag ascending, stems without a tag last */
  stems: { tag: string | null }[]
}

export interface UnsyncedDevice {
  /** The installation id of the app; one user can have several devices */
  install_id: string
  /** "SM-A515F, Android 13, Chrome"; null if the app sent none (older app versions) */
  label: string | null
  /** Entries without the photos, and photos, as of the device's last request */
  pending_entries: number
  pending_photos: number
  /** Server time minus the reported age: since then data has been only on the device */
  oldest_pending_at: string
  /** Last successful sync or photo upload of this device; null = none since the server knows the device */
  last_synced_at: string | null
}

/** Today "round_wood" and "sawn_timber" */
export interface DashboardCardsSection {
  type: 'cards'
  key: string
  /** "Rundholz" */
  label: string
  /** "In Stämmen und Raummetern (Rm)" */
  description: string | null
  cards: DashboardCard[]
}

export interface DashboardCard {
  key: string
  /** "Tempo", "14×14 (groß)" */
  label: string
  /** Formatted by the server (de-DE): "16,3", "KW 51"; "–" if not calculable */
  value: string
  /** "Stämme / Woche", "%", "m³"; null = none */
  unit: string | null
  /** Second line, formatted by the server: "50,0 %", "≈ 3,75 Rm / Woche"; null = none */
  secondary: string | null
  /** Colour square before the label as on the page "Polter"; null = none */
  marker: 'large' | 'small' | null
  /** Framed in the accent colour */
  highlight: boolean
  /** Starts a new row */
  starts_row: boolean
  /** Info button, same meaning as in KeyFigure */
  formula: string
  inserted: string | null
  note: string | null
}

/** Processed stems in classes of 2 cm by the mean of both diameters ("stems_by_diameter"). Numbers raw, the administration formats and sorts. */
export interface DashboardDiameterSection {
  type: 'diameter_classes'
  key: string
  /** "Stämme nach Mittendurchmesser": the section heading above the card, as with the card sections; the card has no title of its own */
  label: string
  /** The whole calculation, one term each ("Durchmesser" …); the texts carry the attribute names from the database */
  notes: { term: string; text: string }[]
  /** Ascending by from_cm, from the smallest to the largest class with a stem; empty classes in between with 0 */
  rows: DiameterClass[]
  /** Processed stems without any diameter: not in a class */
  without_diameter: number
}

/** Processed stems ("weekly_stems") or sawn beams ("weekly_beams") per week over all piles, directly below the card section they belong to */
export interface DashboardWeeksSection {
  type: 'weekly_stems' | 'weekly_beams'
  key: string
  /** Chart title: "Bearbeitete Stämme pro Woche", "Gesägte Balken pro Woche" */
  label: string
  /**
   * Monday of the ISO week (YYYY-MM-DD, Europe/Berlin), ascending, from the first week with a processed stem or a sawn beam to the current week (the last entry),
   * empty weeks with 0; empty without either. Both sections carry the same list.
   * large, small: sawn beams of the week by size. stems: processed stems in the week, by the rule of the card "Tempo"
   * (first "sawn" or "unsawable" = yes, else the cross-section or the first beam); a stem without such a time counts in no week.
   */
  weeks: { week_start: string; large: number; small: number; stems: number }[]
  /** Mean per week (stems for "weekly_stems", beams for "weekly_beams") over the last completed weeks by the rule of the card "Tempo", at most 4, the current week does not count; null if none */
  average_per_week: number | null
  size_labels: { large: string; small: string }
}

// --- GET /api/insights/pile-cards --------------------------------------------

// GET /api/insights/pile-cards – see "Access". The page "Polter" of the administration.
export interface PileCardsResponse {
  /** The newest pile first (the option ids are UUIDv7, so descending by id) */
  sections: PileCardSection[]
}

/** One card per pile with at least one stem (inactive options too). */
export interface PileCardSection {
  type: 'pile'
  /** "pile-" + option id */
  key: string
  /** "2601-010145 (Krummes F)"; without master data the option label */
  label: string
  /** The whole calculation, one term each; the texts carry the attribute names from the database */
  notes: { term: string; text: string }[]
  stems: number
  /** Raummeter of the pile, null = not entered */
  stacked_volume: number | null
  latitude: number | null
  longitude: number | null
  /** Stems: sawn (as on the dashboard), unsawable and not sawn, the rest */
  progress: { sawn: number; not_sawable: number; open: number }
  /** Volume of the sawn beams in fm (same definition as the m³ of the dashboard card "Gesägt gesamt"); null without a sawn stem */
  sawn_timber_m3: number | null
  /** Sawn beams of the pile by size (large: shorter side of the cross-section ≥ 12 cm; a stem sawn whole is one beam, one without a readable cross-section counts in neither) */
  beams: { large: number; small: number }
  /** Labels of the two sizes, "14×14 (groß)" and "10×14 (klein)" */
  size_labels: { large: string; small: string }
}

export interface DiameterClass {
  /** A class holds two whole cm (the class diameter is rounded commercially, half up): 32 and 33 cm are from_cm 32, to_cm 34, shown as "32–33 cm" */
  from_cm: number
  /** Not in the class (half-open interval from_cm ≤ d < to_cm): the next class starts here */
  to_cm: number
  /** Processed stems, the unsawable ones included */
  stems: number
  not_sawable: number
  /** Sawn timber ÷ round wood of the sawn stems, 0–1; null without a sawn stem */
  yield: number | null
  /** Large beams ÷ sawn stems, a stem sawn whole is one beam; null without a sawn stem. Large: shorter side of the cross-section ≥ 12 cm; without a readable cross-section a beam counts in neither */
  beams_per_stem_large: number | null
  /** Small beams (shorter side < 12 cm) ÷ sawn stems, as beams_per_stem_large */
  beams_per_stem_small: number | null
}

// --- /api/admin/users --------------------------------------------------------
// User management in the administration (roles admin and superadmin, otherwise 403). Users are never deleted, only blocked (their events refer to them).
// Rules, checked by the server (403 if broken, the administration hides what is not allowed; the flags below say what the acting user may do):
// admin and superadmin create, rename, block and unblock users with the role "user" and issue them a new invite code; only the superadmin does the
// same for users with the role "admin" and gives or takes the role "admin"; nobody changes, blocks or creates a superadmin; nobody blocks themselves.
// The "invite" is the personal code (the app has no link that signs in, the code is typed; the app explains the installation itself).

/** GET /api/admin/users: everybody, in the order of creation, blocked users too. */
export interface AdminUsersResponse {
  users: AdminUser[]
  /** The roles the acting user may give to a new user (admin: user; superadmin: user, admin). */
  creatable_roles: Exclude<UserRole, 'superadmin'>[]
}

export interface AdminUser {
  id: Uuid
  name: string
  role: UserRole
  /** The group decides which attributes the user sees in the app; the role only governs the administration. */
  group_id: Uuid
  created_at: Timestamp
  /** Blocked since then; the invite code does not work and the user is out at once. Null = active. */
  revoked_at: Timestamp | null
  /** Latest time events of the user reached the server (a sync); null if none yet. */
  last_active_at: Timestamp | null
  /** Rename, block, unblock or issue a new invite code. */
  can_manage: boolean
  /** Block (not oneself); unblocking needs can_manage. */
  can_block: boolean
  /** Give or take the role "admin" (superadmin only, never for a superadmin). */
  can_set_role: boolean
}

/**
 * POST /api/admin/users (answers 201 with AdminInviteResponse; name and role are required, role is not "superadmin").
 * PATCH /api/admin/users/{id} (answers 200 with AdminUserResponse; fields left out stay as they are; 404 for an unknown id).
 * Status 422 as AttributeErrorsResponse: field "name", "role", "group_id" or "blocked".
 */
export interface AdminUserInput {
  name: string
  role: Exclude<UserRole, 'superadmin'>
  /** Optional when creating: the group with sees_all_attributes named "V29", else the first group by name. 422 for an unknown id. Changing it needs can_manage. */
  group_id: Uuid
  /** true blocks, false unblocks (the same code works again). */
  blocked: boolean
}

export interface AdminUserResponse {
  user: AdminUser
}

/**
 * The invite code is a password: only its hash is stored, so it is shown exactly once, in the answer to the call that makes it. Nothing shows it
 * again (the list and the single user carry none); whoever loses it gets a new one.
 * POST /api/admin/users answers 201 with this (see AdminUserInput), and so does
 * POST /api/admin/users/{id}/invite (no body): a new code; the old one stops working at once (whoever uses it has to sign in again).
 * 409 for a blocked user.
 */
export interface AdminInviteResponse extends AdminUserResponse {
  invite: {
    /** "K7QM-4XHT-9RDP" */
    code: string
  }
}

// --- /api/admin/groups ------------------------------------------------------
// Groups decide which attributes their members see in the app (roles admin and superadmin, otherwise 403); roles stay as they are and only govern access to
// the administration. Every user belongs to exactly one group. The administration itself always shows every attribute. The server enforces nothing in the app
// (see Snapshot.hidden_attribute_ids).

/** GET /api/admin/groups: sorted by name. */
export interface AdminGroupsResponse {
  groups: AdminGroup[]
}

export interface AdminGroup {
  id: Uuid
  /** Required, unique (without regard to case), trimmed, at most 255 characters. */
  name: string
  /** true: the members see all attributes, future ones included. false: only the ones in attribute_ids; a new attribute stays hidden until it is enabled. */
  sees_all_attributes: boolean
  /** Empty while sees_all_attributes is true (the list is not kept), otherwise the enabled attributes in their order. */
  attribute_ids: Uuid[]
  /** Everybody in the group, blocked users too, by name. */
  users: { id: Uuid; name: string }[]
}

/**
 * POST /api/admin/groups (answers 201 with the AdminGroup) and PATCH /api/admin/groups/{id} (answers 200 with the AdminGroup; fields left out stay as they are;
 * 404 for an unknown id). A new group without sees_all_attributes and attribute_ids sees only the enabled ones, none yet.
 * Status 422 as AttributeErrorsResponse: field "name" (empty, too long, taken), "sees_all_attributes" or "attribute_ids" (not a list, unknown attribute).
 * DELETE /api/admin/groups/{id}: 204; 409 while the group has users; 404 for an unknown id.
 */
export interface AdminGroupInput {
  name: string
  sees_all_attributes: boolean
  attribute_ids: Uuid[]
}

// --- /api/admin/attributes --------------------------------------------------
// Maintenance of attributes in the administration (roles admin and superadmin, otherwise 403). The app gets changes through the snapshot as before.
// An attribute with a key is a system attribute: created and changed by migrations; PATCH accepts only name and description (any other field that differs answers 422), and its order can change.
// Attributes are never deleted. Changes leave no events and do not appear in the activity list.

/** GET /api/admin/attributes: every attribute in order, inactive ones and inactive options too. */
export interface AdminAttributesResponse {
  attributes: AdminAttribute[]
}

export interface AdminAttribute extends Attribute {
  /** Has a key: only name, description and order can be changed in the administration. */
  is_system: boolean
  /** At least one value was recorded, on a voided item too: type, is_series and is_inheritable can then no longer change. */
  has_values: boolean
}

/**
 * POST /api/admin/attributes (answers 201 with the AdminAttribute, appended to the order; name and type are required, the rest defaults to
 * description '', unit null, is_series false, is_multiline false, is_inheritable false, applies_to both kinds, hidden_when [], active true) and
 * PATCH /api/admin/attributes/{id} (answers 200 with the AdminAttribute; fields left out stay as they are; 404 for an unknown id).
 * Unknown fields (id, key, sort_order, is_system, has_values) are ignored, so a fetched attribute can be sent back changed.
 */
export interface AdminAttributeInput {
  name: string
  description: string
  /** Not 'photo'. Does not change (422) once values are recorded or while another attribute names this one in hidden_when. */
  type: Exclude<AttributeType, 'photo'>
  /** Only for type 'number'. */
  unit: string | null
  /** Only for number, text, date and month. */
  is_series: boolean
  /** Only true for text. */
  is_multiline: boolean
  is_inheritable: boolean
  /** At least one. */
  applies_to: ItemKind[]
  /** Ids of yes/no attributes other than this one. Not changeable on a system attribute. */
  hidden_when: string[]
  active: boolean
  /**
   * Type 'choice': the complete list in order, at least one active. With id = existing option, without = new.
   * An existing option must not be left out (options are never deleted, only set to active: false).
   */
  options: { id?: Uuid; label: string; active: boolean }[]
}

/** PUT /api/admin/attributes/order: every attribute id once (system attributes too) in the new order; answers 200 with AdminAttributesResponse. */
export interface AdminAttributeOrderRequest {
  ids: Uuid[]
}

/**
 * Status 422 when a rule is broken: German messages ready for display, all violations at once.
 * field = the field of AdminAttributeInput ("name", "type", "unit", "applies_to", "hidden_when", "is_series", "is_multiline", "is_inheritable", "options"),
 * for one option "options.<index>.label" or "options.<index>.id"; "ids" for the order. Locked by has_values: type, is_series, is_inheritable.
 */
export interface AttributeErrorsResponse {
  errors: { field: string; message: string }[]
}

// --- /api/admin/piles --------------------------------------------------------
// Master data of the piles ("Polter") from the handover record of the forestry office (roles admin and superadmin, otherwise 403).
// A pile is an option of the attribute with the key 'source'; the value recorded on a timber item stays the option id, so the app, the sync and
// the snapshot do not change. The server derives the label of the option on every save: "number (location)", or only the number, and overwrites
// the option with it. Nothing is deleted and the administration does not deactivate piles (the activity of the option stays as it is). No events,
// not in the activity list.

/** GET /api/admin/piles: every option of the attribute with key 'source', in order, inactive options too. An option without master data has null fields. */
export interface AdminPilesResponse {
  piles: AdminPile[]
}

export interface AdminPile {
  /** The option id. */
  id: Uuid
  /** As stored on the option, the one the app shows. */
  label: string
  /** The forester's pile number, free text; null only for an option that has no master data yet. */
  number: string | null
  /** Storage place per forester. */
  location: string | null
  /** Decimal degrees. */
  latitude: number | null
  longitude: number | null
  /** Raummeter. */
  stacked_volume: number | null
}

/**
 * POST /api/admin/piles (answers 201 with the AdminPile; creates the option, appended at the end, and its master data; fields left out are null,
 * a missing number is 422) and PATCH /api/admin/piles/{id} (answers 200 with the AdminPile; fields left out stay as they are; 404 for an unknown id;
 * the master data of an option that had none is created with the first PATCH, which needs the number).
 * Status 422 as AttributeErrorsResponse, field = the field of AdminPileInput. Rules, all violations at once: the number is set (texts are trimmed,
 * empty = null, at most 32 and 200 characters), no other pile has the same number or the same label, latitude (-90 to 90) and longitude
 * (-180 to 180) come together or not at all, stacked_volume is above 0 with at most two decimals.
 */
export interface AdminPileInput {
  number: string
  location: string | null
  latitude: number | null
  longitude: number | null
  stacked_volume: number | null
}
