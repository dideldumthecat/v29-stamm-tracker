import { plural } from '@/utils/plural'

const DAY_MS = 86_400_000

/**
 * Whole days (at least 1) the oldest of these times (entries: recorded_at, photos: taken_at) has been only on
 * this device, once that is more than 24 hours; otherwise null. Unreadable times are ignored.
 */
export function overdueDays(times: string[], now = Date.now()): number | null {
  const oldest = Math.min(...times.map((time) => Date.parse(time)).filter(Number.isFinite))
  // Infinity: nothing pending.
  return now - oldest > DAY_MS ? Math.floor((now - oldest) / DAY_MS) : null
}

/** Whole minutes since the oldest of these times; null if there is none. Same basis as `overdueDays` (header X-Oldest-Pending-Age-Min). */
export function oldestAgeMinutes(times: string[], now = Date.now()): number | null {
  const oldest = Math.min(...times.map((time) => Date.parse(time)).filter(Number.isFinite))
  return Number.isFinite(oldest) ? Math.max(0, Math.floor((now - oldest) / 60_000)) : null
}

/** The text of the reminder box on the sync page; `entries` without photos. */
export function reminderText(entries: number, photos: number, days: number): string {
  const subject = [
    entries > 0 && plural(entries, 'Eintrag', 'Einträge'),
    photos > 0 && plural(photos, 'Foto', 'Fotos'),
  ]
    .filter(Boolean)
    .join(' und ')
  const single = entries + photos === 1
  return `${subject} ${single ? 'liegt' : 'liegen'} seit ${plural(days, 'Tag', 'Tagen')} nur auf diesem Gerät und ${single ? 'wurde' : 'wurden'} noch nicht hochgeladen. Bitte bei gutem Empfang baldmöglichst synchronisieren.`
}
