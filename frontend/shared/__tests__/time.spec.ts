import { describe, expect, it, vi } from 'vitest'

import { formatAgo, formatRecent } from '../time'

// Berlin wall-clock time; only used in winter (UTC+1), so the tests do not depend on the machine's time zone.
const at = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(Date.UTC(y, m - 1, d, h - 1, min))
const iso = (date: Date) => date.toISOString()

// Wednesday, 2026-11-25, 08:35 in Berlin
const now = at(2026, 11, 25, 8, 35)

describe('formatRecent', () => {
  const cases: [string, Date, string][] = [
    ['today', at(2026, 11, 25, 8, 5), 'heute, 08:05'],
    ['today at midnight', at(2026, 11, 25, 0, 0), 'heute, 00:00'],
    ['yesterday just before midnight', at(2026, 11, 24, 23, 59), 'gestern, 23:59'],
    [
      'yesterday less than 24 hours ago is still by calendar day',
      at(2026, 11, 24, 9, 0),
      'gestern, 09:00',
    ],
    ['two days ago', at(2026, 11, 23, 8, 12), 'Mo, 08:12'],
    ['six days ago', at(2026, 11, 19, 17, 10), 'Do, 17:10'],
    ['exactly seven days ago', at(2026, 11, 18, 14, 2), '18.11., 14:02'],
    ['older', at(2026, 3, 4, 9, 7), '04.03., 09:07'],
    ['other year', at(2025, 11, 24, 14, 2), '24.11.2025, 14:02'],
    ['in the future (wrong device clock)', at(2026, 11, 26, 10, 0), '26.11., 10:00'],
    ['in the future, other year', at(2027, 1, 2, 10, 0), '02.01.2027, 10:00'],
  ]
  it.each(cases)('%s', (_, date, expected) => {
    expect(formatRecent(iso(date), now)).toBe(expected)
  })

  it('counts calendar days across the year change', () => {
    const newYear = at(2027, 1, 2, 12, 0)
    expect(formatRecent(iso(at(2027, 1, 1, 23, 0)), newYear)).toBe('gestern, 23:00')
    expect(formatRecent(iso(at(2026, 12, 31, 9, 0)), newYear)).toBe('Do, 09:00')
    expect(formatRecent(iso(at(2026, 12, 26, 9, 0)), newYear)).toBe('26.12.2026, 09:00')
  })

  it('counts the day by Berlin time: 23:30 UTC in winter is already the next day', () => {
    // 2026-11-24T23:30Z = 00:30 on the 25th in Berlin; in UTC it would still be yesterday.
    expect(formatRecent('2026-11-24T23:30:00Z', now)).toBe('heute, 00:30')
    expect(formatRecent('2026-11-24T22:59:00Z', now)).toBe('gestern, 23:59')
    // 23:30 UTC on the 25th is the 26th in Berlin, i.e. the future.
    expect(formatRecent('2026-11-25T23:30:00Z', now)).toBe('26.11., 00:30')
  })

  it('works without a given time', () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    expect(formatRecent(iso(at(2026, 11, 25, 7, 0)))).toBe('heute, 07:00')
    vi.useRealTimers()
  })
})

describe('formatAgo', () => {
  const ago = (ms: number) => iso(new Date(now.getTime() - ms))
  const MIN = 60_000
  const HOUR = 60 * MIN

  const cases: [string, string, string][] = [
    ['now', ago(0), 'gerade eben'],
    ['59 seconds', ago(59_999), 'gerade eben'],
    ['one minute', ago(MIN), 'vor 1 Min.'],
    ['five minutes', ago(5 * MIN + 30_000), 'vor 5 Min.'],
    ['59 minutes', ago(59 * MIN + 59_000), 'vor 59 Min.'],
    ['one hour', ago(HOUR), 'vor 1 Std.'],
    ['three hours', ago(3 * HOUR), 'vor 3 Std.'],
    ['23 hours', ago(23 * HOUR + 59 * MIN), 'vor 23 Std.'],
    ['24 hours', ago(24 * HOUR), 'gestern'],
    ['two days', iso(at(2026, 11, 23, 20, 0)), 'vorgestern'],
    ['three days', iso(at(2026, 11, 22, 20, 0)), 'vor 3 Tagen'],
    ['six days', iso(at(2026, 11, 19, 0, 0)), 'vor 6 Tagen'],
    ['exactly seven days', iso(at(2026, 11, 18, 8, 35)), '18.11.'],
    ['older', iso(at(2026, 3, 4, 9, 7)), '04.03.'],
    ['other year', iso(at(2025, 11, 24, 14, 2)), '24.11.2025'],
    ['half a minute ahead (clock difference)', ago(-30_000), 'gerade eben'],
    ['a day ahead (wrong clock)', ago(-24 * HOUR), '26.11.'],
  ]
  it.each(cases)('%s', (_, timestamp, expected) => {
    expect(formatAgo(timestamp, now)).toBe(expected)
  })

  it('switches from hours to "gestern" by calendar day once a day has passed', () => {
    const justAfterMidnight = at(2026, 11, 25, 0, 30)
    expect(formatAgo(iso(at(2026, 11, 24, 23, 0)), justAfterMidnight)).toBe('vor 1 Std.')
    expect(formatAgo(iso(at(2026, 11, 24, 0, 10)), justAfterMidnight)).toBe('gestern')
  })

  it('counts the day by Berlin time: 23:30 UTC in winter is already the next day', () => {
    // 00:40 on the 25th in Berlin; 23:30Z on the 24th is 70 minutes ago and 22:30Z is on the 24th.
    const justAfterMidnight = new Date('2026-11-24T23:40:00Z')
    expect(formatAgo('2026-11-24T23:30:00Z', justAfterMidnight)).toBe('vor 10 Min.')
    expect(formatAgo('2026-11-23T23:30:00Z', justAfterMidnight)).toBe('gestern')
    expect(formatAgo('2026-11-23T22:30:00Z', justAfterMidnight)).toBe('vorgestern')
  })

  it('counts calendar days across the year change', () => {
    expect(formatAgo(iso(at(2026, 12, 30, 12, 0)), at(2027, 1, 2, 12, 0))).toBe('vor 3 Tagen')
    expect(formatAgo(iso(at(2026, 12, 25, 12, 0)), at(2027, 1, 2, 12, 0))).toBe('25.12.2026')
  })
})
