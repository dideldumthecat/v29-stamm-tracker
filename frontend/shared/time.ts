import { onMounted, onUnmounted, ref } from 'vue'

// Calendar days, weekdays and clock times are those of Berlin (as in the activity list and the weekly figures of the server), whatever the device's time zone is.
const berlin = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']
const relative = new Intl.RelativeTimeFormat('de', { numeric: 'auto', style: 'short' })

/** The Berlin wall clock of an instant, all parts as two-digit text (the year with four digits). */
function clock(date: Date) {
  const { year, month, day, hour, minute } = Object.fromEntries(
    berlin.formatToParts(date).map((part) => [part.type, part.value]),
  )
  const dayNumber = Date.UTC(Number(year), Number(month) - 1, Number(day)) / 86_400_000
  // 1970-01-01 was a Thursday.
  const weekday = WEEKDAYS[(((dayNumber + 4) % 7) + 7) % 7]
  return { year, month, day, time: `${hour}:${minute}`, dayNumber, weekday }
}

/** Calendar days from `at` to `now`: 0 = same day, 1 = yesterday, negative = in the future. */
const daysBetween = (at: Date, now: Date) => clock(now).dayNumber - clock(at).dayNumber

/** "24.11."; with the year if it is not the current one: "24.11.2025". */
function dateOf(at: Date, now: Date): string {
  const { year, month, day } = clock(at)
  return `${day}.${month}.${year === clock(now).year ? '' : year}`
}

/** A point in time for lists: "heute, 08:35", "gestern, 17:10", "Mo, 08:12", "24.11., 14:02". */
export function formatRecent(timestamp: string, now: Date = new Date()): string {
  const at = new Date(timestamp)
  const { time, weekday } = clock(at)
  const days = daysBetween(at, now)
  if (days === 0) return `heute, ${time}`
  if (days === 1) return `gestern, ${time}`
  if (days >= 2 && days <= 6) return `${weekday}, ${time}`
  return `${dateOf(at, now)}, ${time}`
}

/** How long ago something was: "gerade eben", "vor 5 Min.", "vor 3 Std.", "gestern", "vor 3 Tagen", then "24.11.". */
export function formatAgo(timestamp: string, now: Date = new Date()): string {
  const at = new Date(timestamp)
  const elapsed = now.getTime() - at.getTime()
  // A minute of clock difference between device and server is normal; more is a wrong clock.
  if (elapsed < -60_000) return dateOf(at, now)
  if (elapsed < 60_000) return 'gerade eben'
  const minutes = Math.floor(elapsed / 60_000)
  if (minutes < 60) return relative.format(-minutes, 'minute')
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return relative.format(-hours, 'hour')
  const days = daysBetween(at, now)
  return days < 7 ? relative.format(-days, 'day') : dateOf(at, now)
}

// One clock for all relative times on the page: a single timer, running while a component uses it.
const now = ref(new Date())
let users = 0
let timer: ReturnType<typeof setInterval> | undefined

/** The current time, refreshed every minute; pass it to `formatAgo` so the text keeps up. */
export function useNow() {
  onMounted(() => {
    now.value = new Date()
    if (users++ === 0) timer = setInterval(() => (now.value = new Date()), 60_000)
  })
  onUnmounted(() => {
    if (--users === 0) clearInterval(timer)
  })
  return now
}
