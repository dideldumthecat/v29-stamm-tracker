/**
 * One report per app start: how the app runs and what it finds on the device. With the install_id it tells a start on
 * a device that lost its data (new id, nothing local) from one that only lost its sign-in cookie (known id, data there).
 */
import { record } from '@/diagnostics/record'
import { sendDiagnostics } from '@/diagnostics/send'

export interface StartupFacts {
  /** Result of the request for persistent storage; null if the browser cannot say. */
  storagePersisted: boolean | null
  /** The device already held items in the snapshot or entries in the queue. */
  localData: boolean
  pendingEntries: number
  pendingPhotos: number
}

const megabytes = (bytes: number | undefined) =>
  typeof bytes === 'number' ? Math.round(bytes / 1_048_576) : null

/** iOS has no display-mode query for home-screen apps, only its own navigator.standalone. */
function displayMode(): 'standalone' | 'browser' {
  const iosStandalone = (navigator as { standalone?: boolean }).standalone === true
  return iosStandalone || window.matchMedia?.('(display-mode: standalone)').matches
    ? 'standalone'
    : 'browser'
}

async function storageEstimate() {
  try {
    return await navigator.storage?.estimate?.()
  } catch {
    return undefined
  }
}

/** Never rejects; what the browser does not tell becomes null. */
export async function recordStartup(facts: StartupFacts) {
  const estimate = await storageEstimate()
  // The time makes the message unique: equal entries are merged (first one's details kept), but every start has its own facts.
  await record('info', 'startup', `App started at ${new Date().toISOString()}`, {
    display_mode: displayMode(),
    storage_persisted: facts.storagePersisted,
    storage_used_mb: megabytes(estimate?.usage),
    storage_quota_mb: megabytes(estimate?.quota),
    local_data: facts.localData,
    pending_entries: facts.pendingEntries,
    pending_photos: facts.pendingPhotos,
  })
  // Sending starts at the same moment: the entry should not wait for the next trigger.
  void sendDiagnostics()
}
