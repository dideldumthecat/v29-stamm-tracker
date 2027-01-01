import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActivityChange, ActivityEntry } from '@/api/contract'

import {
  beamsOf,
  historyPoints,
  isProcessed,
  normalizeTag,
  photoFileName,
  plaqueTag,
  splitValues,
  timelineRows,
  type HistoryPoint,
} from '@/detail'
import { activityFixture } from './fakeActivity'
import { processingAttributes, stem as stemOf } from './fakeStems'
import { snapshotFixture, stemPhotos } from './fakeSnapshot'

const { timber_items: items, attributes, users } = snapshotFixture
const stem = items.find((item) => item.tag_number === '104')!
const beamC = items.find((item) => item.tag_number === '104-C')!

// The origin dates show the year only outside the current one, so the clock is pinned.
const today = (iso: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(iso) })
// Also right away: the describe blocks work out their rows while the file is collected, before any hook runs.
today('2026-11-09T12:00:00Z')
beforeEach(() => today('2026-11-09T12:00:00Z'))
afterEach(() => vi.useRealTimers())
describe('normalizeTag', () => {
  it('ignores leading zeros and the case of the letter', () => {
    expect(normalizeTag('104')).toBe('104')
    expect(normalizeTag('00104')).toBe('104')
    expect(normalizeTag('104-c')).toBe('104-C')
    expect(normalizeTag('0104-C')).toBe('104-C')
  })

  it('refuses anything that is no tag of the plaque range', () => {
    for (const text of ['', '0', '00000', '2000', 'abc', '104-', '104-CD', '104-1', '-A', '1 04'])
      expect(normalizeTag(text)).toBeNull()
  })
})

describe('file names', () => {
  it('write the tag as on the plaque and count the photos from 1', () => {
    expect(plaqueTag('104')).toBe('00104')
    expect(photoFileName('104', 1)).toBe('00104-1.jpg')
    expect(photoFileName('104-C', 2)).toBe('00104-C-2.jpg')
  })
})

describe('splitValues', () => {
  const parts = splitValues(stem, undefined, attributes, users)

  it('takes the photos by attribute type, oldest first', () => {
    expect(parts.photos.map((photo) => photo.id)).toEqual(stemPhotos)
    // the first has its capture time, the second falls back to the time of the recording
    expect(parts.photos.map((photo) => photo.taken_at)).toEqual([
      '2026-10-27T14:05:00.000Z',
      '2026-10-30T23:30:00.000Z',
    ])
  })

  it('sorts the photos by the time shown, so library photos come in capture order', () => {
    const photosId = attributes.find((attribute) => attribute.type === 'photo')!.id
    const [first, second] = stem.values[photosId]
    const lateLibraryPhoto = { ...first, taken_at: '2026-11-05T08:00:00.000Z' }
    const reordered = {
      ...stem,
      values: { ...stem.values, [photosId]: [lateLibraryPhoto, second] },
    }

    const photos = splitValues(reordered, undefined, attributes, users).photos
    expect(photos.map((photo) => photo.id)).toEqual([stemPhotos[1], stemPhotos[0]])
  })

  it('lists the attributes in V29 order, notes included, without photos, an inactive one only with a value', () => {
    expect(parts.rows.map((row) => row.name)).toEqual([
      'Holzart',
      'Fälldatum',
      'Lieferdatum',
      'Lagerplatz',
      'Gesägt',
      'Holzfeuchte',
      'Notiz',
    ])
  })

  describe('rows by kind', () => {
    const names = (item: typeof stem, parent?: typeof stem, list = attributes) =>
      splitValues(item, parent, list, users).rows.map((row) => row.name)
    const idOf = (name: string) => attributes.find((a) => a.name === name)!.id
    const wholeSawn = (sawn: boolean) => {
      const item = structuredClone(stem)
      item.has_children = false
      item.values[idOf('Gesägt')][0].value = sawn
      return item
    }

    it('leaves out what applies to the other kind: no stem attributes without value on a beam, no beam attributes on a stem', () => {
      const beam = names(
        items.find((i) => i.tag_number === '104-B')!,
        stem,
      )
      expect(beam).not.toContain('Lagerplatz')
      expect(beam).toContain('Sortierklasse')
      expect(names(stem)).not.toContain('Sortierklasse')
      expect(names(items.find((i) => i.tag_number === '7')!)).not.toContain('Sortierklasse')
    })

    it('gives a stem sawn whole the beam attributes as well', () => {
      expect(names(wholeSawn(true))).toContain('Sortierklasse')
      expect(names(wholeSawn(false))).not.toContain('Sortierklasse')
    })

    it('shows a yes/no attribute without a value as "nein" if it applies to the kind, no row if it does not', () => {
      const row = (item: typeof stem, parent?: typeof stem) =>
        splitValues(item, parent, attributes, users).rows.find((r) => r.name === 'Gesägt')
      const unrecorded = structuredClone(stem)
      delete unrecorded.values[idOf('Gesägt')]
      expect(row(unrecorded)!.lines).toEqual([{ text: 'nein', source: '' }])
      // "Gesägt" applies to stems only: a beam without a value of its own or inherited has no row
      const beam = structuredClone(beamC)
      delete beam.values[idOf('Gesägt')]
      expect(row(beam, unrecorded)).toBeUndefined()
    })

    it('keeps a row with a value although the attribute does not apply (old data)', () => {
      const item = structuredClone(stem)
      item.values[idOf('Sortierklasse')] = beamC.values[idOf('Sortierklasse')]
      expect(names(item)).toContain('Sortierklasse')
    })

    it('shows an inactive attribute only with a value', () => {
      const inactive = attributes.map((a) =>
        a.name === 'Lagerplatz' ? { ...a, active: false } : a,
      )
      expect(names(stem, undefined, inactive)).not.toContain('Lagerplatz')
      const item = structuredClone(stem)
      item.values[idOf('Lagerplatz')] = [{ ...stem.values[idOf('Holzart')][0] }]
      expect(names(item, undefined, inactive)).toContain('Lagerplatz')
    })
  })

  it('writes values with who and when, booleans as ja/nein, a series newest first, nothing recorded as empty', () => {
    const row = (name: string) => parts.rows.find((candidate) => candidate.name === name)!
    expect(row('Holzart').lines).toEqual([{ text: 'Stieleiche', source: 'Alex Beispiel · 29.10.' }])
    expect(row('Fälldatum').lines[0].text).toBe('10/2026')
    expect(row('Gesägt').lines).toEqual([{ text: 'ja', source: 'Aaron Bauer · 31.10.' }])
    expect(row('Holzfeuchte').lines.map((line) => line.text)).toEqual(['41 %', '48,5 %'])
    expect(row('Lieferdatum').lines).toEqual([])

    const unsawn = structuredClone(stem)
    unsawn.values[attributes.find((a) => a.name === 'Gesägt')!.id][0].value = false
    const rows = splitValues(unsawn, undefined, attributes, users).rows
    expect(rows.find((candidate) => candidate.name === 'Gesägt')!.lines[0].text).toBe('nein')
  })

  it('lists the text series as a row, newest entry first, and has the latest own time', () => {
    expect(parts.rows.find((row) => row.name === 'Notiz')!.lines).toEqual([
      { text: 'Zweite Zeile\nmit Umbruch', source: 'Aaron Bauer · 31.10.' },
      { text: 'Leichter Drehwuchs', source: 'Alex Beispiel · 29.10.' },
    ])
    expect(parts.lastChanged).toBe('2026-10-31T10:50:00.000Z')
  })

  it('marks what a beam inherits and leaves it out of photos and the last change, but shows only its own notes', () => {
    const beam = splitValues(beamC, stem, attributes, users)
    const row = (name: string) => beam.rows.find((candidate) => candidate.name === name)!
    expect(row('Holzart').lines).toEqual([{ text: 'Stieleiche', source: 'Vom Stamm geerbt' }])
    expect(row('Gesägt').lines[0].source).toBe('Vom Stamm geerbt')
    expect(row('Sortierklasse').lines[0]).toEqual({
      text: 'B',
      source: 'Aaron Bauer · 31.10.',
    })
    expect(row('Notiz').lines).toEqual([{ text: '105x145', source: 'Aaron Bauer · 31.10.' }])
    expect(beam.photos).toEqual([])
    expect(beam.lastChanged).toBe('2026-10-31T10:47:50.000Z')
  })

  it('shows no note of the stem on a beam without its own', () => {
    const beamB = items.find((i) => i.tag_number === '104-B')!
    expect(
      splitValues(beamB, stem, attributes, users).rows.find((row) => row.name === 'Notiz')!.lines,
    ).toEqual([])
  })

  it('has no last change without own values', () => {
    expect(
      splitValues(
        items.find((i) => i.tag_number === '104-B')!,
        stem,
        attributes,
        users,
      ).lastChanged,
    ).toBeUndefined()
  })
})

describe('beamsOf', () => {
  it('returns the beams of a stem in tag order', () => {
    expect(beamsOf(stem, [...items].reverse()).map((beam) => beam.tag_number)).toEqual([
      '104-A',
      '104-B',
      '104-C',
    ])
  })
})

describe('historyPoints', () => {
  const ids = (labels: string[]) =>
    new Set(items.filter((item) => labels.includes(item.tag_number!)).map((item) => item.id))
  const stemId = stem.id

  const change = (at: string, value = 'ja'): ActivityChange => ({
    kind: 'value',
    name: 'Gesägt',
    value,
    recorded_at: `2026-10-31T${at}.000Z`,
  })
  const photo = (at: string): ActivityChange => ({
    kind: 'photo',
    name: 'Fotos',
    value: 'hinzugefügt',
    recorded_at: `2026-10-31T${at}.000Z`,
  })
  /** An entry as the server sends it: one person, the items with their changes. */
  const entry = (
    user: string,
    receivedAt: string,
    parts: Record<string, ActivityChange[]>,
  ): ActivityEntry => ({
    id: `${user}-${receivedAt}`,
    received_at: receivedAt,
    user: { id: user, name: user },
    recorded_from: receivedAt,
    recorded_to: receivedAt,
    event_count: 1,
    items: Object.entries(parts).map(([id, changes]) => ({
      timber_item_id: id,
      label: id,
      changes,
    })),
  })
  const arrived = '2026-10-31T12:00:00.000Z'
  const points = (entries: ActivityEntry[], of = ['a', 'b', 'c']) =>
    historyPoints(entries, new Set(of), 'a')

  it('groups the fixture of 31 October into one point: one save with its beams', () => {
    const result = historyPoints(
      activityFixture.entries,
      ids(['104', '104-A', '104-B', '104-C']),
      stemId,
    )
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({
      user: 'Aaron Bauer',
      recordedAt: '2026-10-31T10:46:00.000Z',
      transferredAt: null,
    })
    expect(result[0].items.map((item) => item.label)).toEqual(['104', '104-A', '104-B', '104-C'])
  })

  it('starts a new point when the person changes or the gap is more than two minutes', () => {
    const result = points([
      entry('Anna', arrived, { a: [change('10:00:00'), change('10:02:00')] }),
      entry('Ben', arrived, { a: [change('10:02:30')] }),
      entry('Anna', arrived, { a: [change('10:04:31')] }),
    ])
    // Anna 10:00 + 10:02 (exactly two minutes), Ben 10:02:30, Anna 10:04:31 (not after Ben's, but a new person again)
    expect(result.map((point) => [point.user, point.recordedAt.slice(11, 19)])).toEqual([
      ['Anna', '10:04:31'],
      ['Ben', '10:02:30'],
      ['Anna', '10:00:00'],
    ])
    expect(result[2].items[0].changes).toHaveLength(2)
  })

  it('chains the gaps: a point may last longer than two minutes as long as no gap is larger', () => {
    const result = points([
      entry('Anna', arrived, { a: [change('10:00:00'), change('10:01:50'), change('10:03:40')] }),
    ])
    expect(result).toHaveLength(1)
    expect(result[0].recordedAt).toBe('2026-10-31T10:00:00.000Z')
  })

  it('puts photos that arrive shortly after the save into its point, later ones into their own', () => {
    const result = points([
      entry('Anna', arrived, { a: [change('10:00:00')] }),
      entry('Anna', '2026-10-31T12:30:00.000Z', { a: [photo('10:01:30'), photo('10:09:00')] }),
    ])
    expect(result.map((point) => point.items[0].changes.map((c) => c.kind))).toEqual([
      ['photo'],
      ['value', 'photo'],
    ])
  })

  it('sorts by device time over entries, not by arrival', () => {
    const result = points([
      entry('Ben', '2026-10-31T13:00:00.000Z', { a: [change('11:00:00')] }),
      entry('Anna', '2026-10-31T12:00:00.000Z', { a: [change('10:00:00')] }),
    ])
    expect(result.map((point) => point.user)).toEqual(['Ben', 'Anna'])
  })

  const created = (at: string): ActivityChange => ({
    kind: 'created',
    name: 'Balken',
    value: 'angelegt',
    recorded_at: `2026-10-31T${at}.000Z`,
  })

  it('shows the shown item first, then beams by tag, of the beams only their creation', () => {
    const result = points([
      entry('Anna', arrived, {
        c: [created('10:00:10'), change('10:00:15')],
        b: [created('10:00:20'), change('10:00:30', 'nein')],
        a: [change('10:00:40')],
      }),
    ])
    expect(result[0].items.map((item) => item.label)).toEqual(['a', 'b', 'c'])
    expect(result[0].items.map((item) => item.changes.map((c) => c.kind))).toEqual([
      ['value'],
      ['created'],
      ['created'],
    ])
  })

  it('drops the other changes of beams before grouping: points that only had those vanish, gaps count without them', () => {
    const result = points([
      entry('Anna', arrived, {
        a: [change('10:00:00'), change('10:03:00')],
        // would bridge the gap between the two stem changes and form a point of its own at 10:20
        b: [change('10:01:30'), photo('10:20:00')],
      }),
      entry('Ben', arrived, { c: [change('10:10:00'), photo('10:10:30')] }),
    ])
    expect(result.map((point) => [point.user, point.recordedAt.slice(11, 19)])).toEqual([
      ['Anna', '10:03:00'],
      ['Anna', '10:00:00'],
    ])
  })

  it('keeps all changes of a beam when it is the shown item', () => {
    const result = historyPoints(
      [entry('Anna', arrived, { b: [created('10:00:00'), change('10:00:30'), photo('10:01:00')] })],
      new Set(['b']),
      'b',
    )
    expect(result).toHaveLength(1)
    expect(result[0].items[0].changes.map((c) => c.kind)).toEqual(['created', 'value', 'photo'])
  })

  it('leaves out items that are not asked for', () => {
    const result = points([
      entry('Anna', arrived, { a: [change('10:00:00')], x: [change('10:00:10')] }),
    ])
    expect(result[0].items.map((item) => item.label)).toEqual(['a'])
    expect(points([entry('Anna', arrived, { x: [change('10:00:00')] })])).toEqual([])
  })

  describe('transferredAt', () => {
    it('is the latest arrival if that is on another German day than the point', () => {
      const result = points([
        entry('Anna', '2026-11-01T08:00:00.000Z', { a: [change('10:00:00')] }),
        entry('Anna', '2026-11-02T08:00:00.000Z', { b: [created('10:00:30')] }),
      ])
      expect(result[0].transferredAt).toBe('2026-11-02T08:00:00.000Z')
    })

    it('is missing on the same day, counted in German time', () => {
      // 22:30 UTC on the 31st is 23:30 in Berlin; 23:30 UTC is already 00:30 on the 1st
      const sameBerlinDay = points([
        entry('Anna', '2026-10-31T22:30:00.000Z', { a: [change('10:00:00')] }),
      ])
      expect(sameBerlinDay[0].transferredAt).toBeNull()
      const nextBerlinDay = points([
        entry('Anna', '2026-10-31T23:30:00.000Z', { a: [change('10:00:00')] }),
      ])
      expect(nextBerlinDay[0].transferredAt).toBe('2026-10-31T23:30:00.000Z')
    })
  })
})

describe('origin date of a value', () => {
  it('has no year in the current year', () => {
    const { rows } = splitValues(stem, undefined, attributes, users)
    expect(rows.find((row) => row.name === 'Holzart')!.lines[0].source).toBe(
      'Alex Beispiel · 29.10.',
    )
  })

  it('has the year in two digits in another year', () => {
    today('2027-01-05T12:00:00Z')
    const { rows } = splitValues(stem, undefined, attributes, users)
    expect(rows.find((row) => row.name === 'Holzart')!.lines[0].source).toBe(
      'Alex Beispiel · 29.10.26',
    )
  })
})

describe('timelineRows', () => {
  const point = (recordedAt: string) => ({ key: recordedAt, recordedAt }) as HistoryPoint
  const marks = (rows: ReturnType<typeof timelineRows>) =>
    rows.map((row) => row.year ?? row.point!.recordedAt.slice(0, 10))
  const newYear = [
    point('2026-01-03T10:00:00Z'),
    point('2025-12-30T10:00:00Z'),
    point('2025-12-29T10:00:00Z'),
  ]

  it('has no year marks if all points are in the current year', () => {
    expect(marks(timelineRows(newYear.slice(0, 1), 2026))).toEqual(['2026-01-03'])
  })

  it('marks every year, also the current one, if the points span a new year', () => {
    expect(marks(timelineRows(newYear, 2026))).toEqual([
      2026,
      '2026-01-03',
      2025,
      '2025-12-30',
      '2025-12-29',
    ])
  })

  it('marks the year if all points are in the previous year', () => {
    expect(marks(timelineRows(newYear.slice(1), 2026))).toEqual([2025, '2025-12-30', '2025-12-29'])
  })

  it('has no rows without points', () => {
    expect(timelineRows([], 2026)).toEqual([])
  })
})

// "Bearbeitet" is the definition of the dashboard (server: StemPieces::isSawn and unsawableMarked)
describe('isProcessed', () => {
  const processed = (spec: Parameters<typeof stemOf>[1], beams = 0) =>
    isProcessed(stemOf('1', spec, beams), beams, processingAttributes)

  it('is true for a stem sawn into beams, with or without the checkmark', () => {
    expect(processed({}, 3)).toBe(true)
    expect(processed({ sawn: true }, 3)).toBe(true)
  })

  it('is true for a stem sawn whole: the checkmark, or a cross-section recorded on the stem', () => {
    expect(processed({ sawn: true })).toBe(true)
    expect(processed({ crossSection: '14,7 x 14,7 cm' })).toBe(true)
  })

  it('is true for a stem marked unsawable', () => {
    expect(processed({ unsawable: true })).toBe(true)
  })

  it('is false for an open stem, also with every "nein" and a diameter', () => {
    expect(processed({})).toBe(false)
    expect(processed({ sawn: false, unsawable: false, max: 40, min: 39 })).toBe(false)
  })
})
