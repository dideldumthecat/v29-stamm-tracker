import { describe, expect, it } from 'vitest'
import type { KeyFigure } from '@/api/contract'

import { formatFigure, formatPercent, formatVolume, numberParts } from '@/keyFigures'

const figure = (value: number | null, unit: KeyFigure['unit']): KeyFigure => ({
  key: unit === '%' ? 'yield' : 'round_wood',
  label: 'x',
  value,
  unit,
  source: '',
  formula: '',
  inserted: null,
  note: null,
})

describe('key figure formatting', () => {
  it('writes cubic metres with three decimals and a comma', () => {
    expect(formatVolume(0.50234)).toBe('0,502')
    expect(formatVolume(0.3)).toBe('0,300')
    expect(formatVolume(12)).toBe('12,000')
    expect(formatVolume(1234.5678)).toBe('1.234,568')
  })

  it('writes the share as whole percent', () => {
    expect(formatPercent(0.6047)).toBe('60')
    expect(formatPercent(0.605)).toBe('61')
    expect(formatPercent(1)).toBe('100')
  })

  it('joins value and unit with a no-break space, and has nothing for a figure that cannot be calculated', () => {
    expect(formatFigure(figure(0.50234, 'fm'))).toBe('0,502 fm')
    expect(formatFigure(figure(0.30376, 'm³'))).toBe('0,304 m³')
    expect(formatFigure(figure(0.6047, '%'))).toBe('60 %')
    expect(formatFigure(figure(null, 'm³'))).toBeNull()
  })

  it('writes the diameter class as the two whole cm it holds', () => {
    expect(formatFigure(figure(32, 'cm'))).toBe('32–33\u00a0cm')
    expect(formatFigure(figure(null, 'cm'))).toBeNull()
  })
})

describe('parts of a dashboard card line', () => {
  const kinds = (line: string) => numberParts(line).map((part) => [part.text, part.kind])

  it('sets number, unit and text apart', () => {
    expect(kinds('74 % der Balken')).toEqual([
      ['74', 'number'],
      [' %', 'unit'],
      [' der Balken', 'text'],
    ])
    expect(kinds('≈ 3,75 Rm / Woche')).toEqual([
      ['≈ ', 'text'],
      ['3,75', 'number'],
      [' Rm', 'unit'],
      [' / Woche', 'text'],
    ])
    expect(kinds('12 Stämme ≈ 45,00 Rm offen')).toEqual([
      ['12', 'number'],
      [' Stämme ≈ ', 'text'],
      ['45,00', 'number'],
      [' Rm', 'unit'],
      [' offen', 'text'],
    ])
  })

  it('knows the units of the server: %, Rm, fm and m³', () => {
    expect(kinds('50,0 % ≈ 1.025,76 Rm')).toEqual([
      ['50,0', 'number'],
      [' %', 'unit'],
      [' ≈ ', 'text'],
      ['1.025,76', 'number'],
      [' Rm', 'unit'],
    ])
    expect(kinds('12,40 fm · 1,23 m³')).toEqual([
      ['12,40', 'number'],
      [' fm', 'unit'],
      [' · ', 'text'],
      ['1,23', 'number'],
      [' m³', 'unit'],
    ])
  })

  it('leaves words after a number grey, also the ones that start like a unit', () => {
    expect(kinds('3 gesägte Stämme')).toEqual([
      ['3', 'number'],
      [' gesägte Stämme', 'text'],
    ])
    expect(kinds('6,52 m³ · aus 62 Stämmen')).toEqual([
      ['6,52', 'number'],
      [' m³', 'unit'],
      [' · aus ', 'text'],
      ['62', 'number'],
      [' Stämmen', 'text'],
    ])
    expect(kinds('5 Rmx, 1 Balken')).toEqual([
      ['5', 'number'],
      [' Rmx, ', 'text'],
      ['1', 'number'],
      [' Balken', 'text'],
    ])
  })

  it('has no parts for an empty line', () => {
    expect(numberParts('')).toEqual([])
  })
})
