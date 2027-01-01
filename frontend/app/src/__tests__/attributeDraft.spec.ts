import { describe, it, expect } from 'vitest'
import type { Attribute, AttributeType, AttributeValueRecord } from '@v29/shared/contract'
import {
  collectDraft,
  emptyDiameterIds,
  missingDiameterErrors,
  parseNumber,
} from '@/utils/attributeDraft'

function attribute(id: string, type: AttributeType, overrides: Partial<Attribute> = {}): Attribute {
  return {
    id,
    key: null,
    name: id,
    description: '',
    type,
    unit: null,
    is_series: false,
    is_multiline: false,
    is_inheritable: false,
    applies_to: ['stem', 'beam'],
    hidden_when: [],
    sort_order: 0,
    active: true,
    options: [],
    ...overrides,
  }
}

function record(value: AttributeValueRecord['value']): AttributeValueRecord[] {
  return [{ value, recorded_at: '2026-10-02T07:12:00Z', user_id: 'u', event_id: 'e' }]
}

describe('parseNumber', () => {
  it('accepts comma and dot as decimal separator', () => {
    expect(parseNumber('34,5')).toBe(34.5)
    expect(parseNumber('34.5')).toBe(34.5)
    expect(parseNumber(' 41 ')).toBe(41)
  })

  it('rejects anything that is not entirely a number', () => {
    const texts = ['', 'abc', '34abc', '34,', '1,2,3']
    expect(texts.map(parseNumber)).toEqual(texts.map(() => null))
  })
})

describe('collectDraft', () => {
  const choice = attribute('choice', 'choice')
  const flag = attribute('flag', 'boolean')
  const date = attribute('date', 'date')
  const number = attribute('number', 'number')
  const note = attribute('note', 'text')
  const series = attribute('series', 'number', { is_series: true })
  const all = [choice, flag, date, number, note, series]

  it('ignores untouched, empty and unchanged input', () => {
    const result = collectDraft(
      all,
      { choice: '', date: '2026-09-28', note: ' ', flag: false, number: '5' },
      {},
      { number: record(5), date: record('2026-09-28') },
    )
    expect(result).toEqual({ changes: [], errors: {} })
  })

  it('records an empty string when a recorded single text is cleared', () => {
    const { changes } = collectDraft(all, { note: '  ' }, {}, { note: record('Anna') })
    expect(changes).toEqual([{ attributeId: 'note', value: '' }])
  })

  it('records nothing for an untouched, never recorded or already cleared text', () => {
    expect(collectDraft(all, {}, {}, { note: record('Anna') }).changes).toEqual([])
    expect(collectDraft(all, { note: '' }, {}, undefined).changes).toEqual([])
    expect(collectDraft(all, { note: '' }, {}, { note: record('') }).changes).toEqual([])
  })

  it('collects values in contract format', () => {
    const { changes, errors } = collectDraft(
      all,
      { choice: 'opt-1', flag: true, date: '2026-09-08', number: '34,5', note: ' hi ' },
      {},
      undefined,
    )
    expect(errors).toEqual({})
    expect(changes).toEqual([
      { attributeId: 'choice', value: 'opt-1' },
      { attributeId: 'flag', value: true },
      { attributeId: 'date', value: '2026-09-08' },
      { attributeId: 'number', value: 34.5 },
      { attributeId: 'note', value: 'hi' },
    ])
  })

  it('records changes to a recorded value, including true → false', () => {
    const { changes } = collectDraft(
      [flag, number],
      { flag: false, number: '6' },
      {},
      { flag: record(true), number: record(5) },
    )
    expect(changes).toEqual([
      { attributeId: 'flag', value: false },
      { attributeId: 'number', value: 6 },
    ])
  })

  it('reports invalid input as error without a change', () => {
    const { changes, errors } = collectDraft(all, { number: '34abc' }, {}, undefined)
    expect(changes).toEqual([])
    expect(Object.keys(errors)).toEqual(['number'])
  })

  it('adds the pending series input after the values already added', () => {
    const { changes } = collectDraft(
      [series],
      { series: '40' },
      { series: [38, 39] },
      {
        series: record(48.5),
      },
    )
    expect(changes.map((change) => change.value)).toEqual([38, 39, 40])
  })

  it('records a pending series input even if it equals the last value', () => {
    const { changes } = collectDraft([series], { series: '41' }, {}, { series: record(41) })
    expect(changes).toEqual([{ attributeId: 'series', value: 41 }])
  })

  it('ignores a whitespace-only entry and trims a real one, also in a text series', () => {
    const notes = attribute('notes', 'text', { is_series: true })
    expect(collectDraft([notes], { notes: ' \n  ' }, {}, undefined)).toEqual({
      changes: [],
      errors: {},
    })
    expect(
      collectDraft([notes], { notes: ' Drehwuchs \n' }, {}, { notes: record('Alt') }).changes,
    ).toEqual([{ attributeId: 'notes', value: 'Drehwuchs' }])
  })

  it('collects a month in contract format and rejects anything else', () => {
    const month = attribute('month', 'month')
    expect(collectDraft([month], { month: '2026-10' }, {}, undefined)).toEqual({
      changes: [{ attributeId: 'month', value: '2026-10' }],
      errors: {},
    })
    expect(collectDraft([month], { month: '' }, {}, undefined)).toEqual({ changes: [], errors: {} })
    // Typed into the plain text field of desktop Firefox and Safari.
    for (const text of ['10/2026', '2026-1', '2026-13', '2026-10-01']) {
      const { changes, errors } = collectDraft([month], { month: text }, {}, undefined)
      expect(changes).toEqual([])
      expect(Object.keys(errors)).toEqual(['month'])
    }
  })

  it('keeps added series values when the pending input is invalid', () => {
    const { changes, errors } = collectDraft([series], { series: 'x' }, { series: [38] }, undefined)
    expect(changes).toEqual([{ attributeId: 'series', value: 38 }])
    expect(errors).toHaveProperty('series')
  })
})

describe('missingDiameterErrors', () => {
  const max = attribute('max', 'number', { key: 'mid_diameter_max', applies_to: ['stem'] })
  const min = attribute('min', 'number', { key: 'mid_diameter_min', applies_to: ['stem'] })
  const note = attribute('note', 'text')
  const all = [max, min, note]
  const check = (
    input: Record<string, string>,
    recorded?: Record<string, AttributeValueRecord[]>,
  ) => missingDiameterErrors(all, collectDraft(all, input, {}, recorded), recorded)

  it('blocks a new item with one diameter, the error sits at the empty one', () => {
    expect(Object.keys(check({ max: '30' }))).toEqual(['min'])
    expect(Object.keys(check({ min: '25' }))).toEqual(['max'])
  })

  it('accepts none or both', () => {
    expect(check({})).toEqual({})
    expect(check({ max: '30', min: '25' })).toEqual({})
  })

  it('leaves an item with one recorded diameter alone while neither is touched', () => {
    expect(check({ note: 'Kern faul' }, { max: record(30) })).toEqual({})
    // Same value again is no change either.
    expect(check({ max: '30' }, { max: record(30) })).toEqual({})
  })

  it('blocks changing the one recorded diameter, and takes the recorded one as filled', () => {
    expect(Object.keys(check({ max: '31' }, { max: record(30) }))).toEqual(['min'])
    expect(check({ min: '25' }, { max: record(30) })).toEqual({})
  })

  it('counts invalid input as filled, so only its own error is reported', () => {
    expect(check({ max: 'abc', min: '25' })).toEqual({})
  })

  it('does nothing without both attributes', () => {
    const only = [max, note]
    expect(
      missingDiameterErrors(only, collectDraft(only, { max: '30' }, {}, undefined), undefined),
    ).toEqual({})
  })
})

describe('emptyDiameterIds', () => {
  const max = attribute('max', 'number', { key: 'mid_diameter_max', applies_to: ['stem'] })
  const min = attribute('min', 'number', { key: 'mid_diameter_min', applies_to: ['stem'] })
  const all = [max, min]
  const check = (
    input: Record<string, string>,
    recorded?: Record<string, AttributeValueRecord[]>,
    attributes = all,
  ) => emptyDiameterIds(attributes, input, {}, recorded)

  it('is empty when both are typed in the draft', () => {
    expect(check({ max: '30', min: '25,5' })).toEqual([])
  })

  it('is empty when both are recorded', () => {
    expect(check({}, { max: record(30), min: record(25) })).toEqual([])
  })

  it('takes one from the draft and one from the record', () => {
    expect(check({ max: '30' }, { min: record(25) })).toEqual([])
  })

  it('lists the missing ones in order of the keys', () => {
    expect(check({ min: '25' })).toEqual(['max'])
    expect(check({})).toEqual(['max', 'min'])
  })

  it('lists a diameter cleared again or typed invalidly', () => {
    expect(check({ max: '', min: 'abc' })).toEqual(['max', 'min'])
  })

  it('keeps a recorded diameter when the input is cleared (empty input never clears it)', () => {
    expect(check({ max: '' }, { max: record(30), min: record(25) })).toEqual([])
  })

  it('counts values added to a series', () => {
    expect(emptyDiameterIds(all, {}, { max: [30], min: [25] }, undefined)).toEqual([])
  })

  it('skips the rule if an attribute is missing or inactive', () => {
    expect(check({}, undefined, [max])).toEqual([])
    expect(check({}, undefined, [max, { ...min, active: false }])).toEqual([])
  })
})
