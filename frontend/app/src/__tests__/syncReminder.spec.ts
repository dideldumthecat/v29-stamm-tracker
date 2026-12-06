import { describe, it, expect } from 'vitest'
import { oldestAgeMinutes, overdueDays, reminderText } from '@/utils/syncReminder'

describe('overdueDays', () => {
  const now = Date.parse('2026-12-06T12:00:00.000Z')
  const ago = (hours: number) => new Date(now - hours * 3_600_000).toISOString()

  it('is null for nothing pending or for times that cannot be read', () => {
    expect(overdueDays([], now)).toBeNull()
    expect(overdueDays(['nonsense'], now)).toBeNull()
  })

  it('is null up to 24 hours and 1 day just above', () => {
    expect(overdueDays([ago(23.99)], now)).toBeNull()
    expect(overdueDays([ago(24)], now)).toBeNull()
    expect(overdueDays([ago(24.01)], now)).toBe(1)
  })

  it('counts whole days from the oldest, whether entry or photo (only entries, only photos, both)', () => {
    expect(overdueDays([ago(80), ago(2)], now)).toBe(3)
    expect(overdueDays([ago(2), ago(50)], now)).toBe(2)
    expect(overdueDays([ago(1), ago(30), ago(5)], now)).toBe(1)
  })

  it('ignores an unreadable time next to a readable one', () => {
    expect(overdueDays(['nonsense', ago(30)], now)).toBe(1)
  })
})

describe('reminderText', () => {
  const end = 'nur auf diesem Gerät und'
  const tail = 'noch nicht hochgeladen. Bitte bei gutem Empfang baldmöglichst synchronisieren.'

  it('names entries and photos in the plural', () => {
    expect(reminderText(72, 23, 3)).toBe(
      `72 Einträge und 23 Fotos liegen seit 3 Tagen ${end} wurden ${tail}`,
    )
  })

  it('says "1 Tag" and uses the singular for a single entry or photo', () => {
    expect(reminderText(1, 0, 1)).toBe(`1 Eintrag liegt seit 1 Tag ${end} wurde ${tail}`)
    expect(reminderText(0, 1, 2)).toBe(`1 Foto liegt seit 2 Tagen ${end} wurde ${tail}`)
  })

  it('leaves out photos or entries that there are none of', () => {
    expect(reminderText(5, 0, 2)).toBe(`5 Einträge liegen seit 2 Tagen ${end} wurden ${tail}`)
    expect(reminderText(0, 4, 2)).toBe(`4 Fotos liegen seit 2 Tagen ${end} wurden ${tail}`)
  })

  it('stays plural for one entry together with one photo', () => {
    expect(reminderText(1, 1, 1)).toBe(
      `1 Eintrag und 1 Foto liegen seit 1 Tag ${end} wurden ${tail}`,
    )
  })
})

describe('oldestAgeMinutes', () => {
  const now = Date.parse('2026-12-06T12:00:00Z')

  it('is the age of the oldest time in whole minutes, null without a readable one', () => {
    expect(oldestAgeMinutes(['2026-12-06T11:59:00Z', '2026-12-06T10:00:30Z', 'x'], now)).toBe(119)
    expect(oldestAgeMinutes([], now)).toBeNull()
    expect(oldestAgeMinutes(['x'], now)).toBeNull()
  })

  it('does not go below 0 for a time ahead of the clock', () => {
    expect(oldestAgeMinutes(['2026-12-06T12:05:00Z'], now)).toBe(0)
  })
})
