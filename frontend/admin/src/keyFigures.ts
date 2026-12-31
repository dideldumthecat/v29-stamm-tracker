import { formatDiameterClass } from '@/diameterClasses'
import type { KeyFigure } from '@/api/contract'

const volume = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
})
const percent = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })

/** Cubic metres with three decimals, German comma: 0.50234 → "0,502". The lists reuse it. */
export const formatVolume = (cubicMetres: number) => volume.format(cubicMetres)

/** A share as whole percent, without the sign: 0.6047 → "60". The lists reuse it. */
export const formatPercent = (share: number) => percent.format(share * 100)

/** "4,10 m" → the same with a no-break space, so that a line of the server never breaks between a number and its unit. */
export const keepUnits = (line: string) =>
  line.replace(/(\d) (?=(?:%|cm|m|m³|fm|Rm)(?![\p{L}\d]))/gu, '$1\u00a0')

/** "32–33 cm" for the diameter class, "0,502 fm", "0,304 m³" or "60 %", the unit set off by a no-break space; null if the figure cannot be calculated. */
export function formatFigure(figure: KeyFigure): string | null {
  if (figure.value === null) return null
  if (figure.unit === 'cm') return keepUnits(formatDiameterClass(figure.value))
  return figure.unit === '%'
    ? `${formatPercent(figure.value)} %`
    : `${formatVolume(figure.value)} ${figure.unit}`
}

const total = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const oneDecimal = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

/** Two decimals, German comma: 6.341 → "6,34". Volumes of the pile cards. */
export const formatTwoDecimals = (value: number) => total.format(value)

/** One decimal, German comma: 40.5 → "40,5". Beams per stem of the dashboard and averages of the pile cards. */
export const formatOneDecimal = (value: number) => oneDecimal.format(value)

export type LinePart = { text: string; kind: 'number' | 'unit' | 'text' }

// The units the server writes in the second line of a card. One that is not in the list stays grey text.
const NUMBER_WITH_UNIT = /(\d[\d.,]*\d|\d)(\s*(?:%|Rm|fm|m³)(?![\p{L}\d]))?/gu

/** How the parts of the second line of a card look: the numbers bold, a unit right behind a number in the colour of the number, the rest grey. */
export const LINE_PART_CLASSES: Record<LinePart['kind'], string> = {
  number: 'font-bold text-ink',
  unit: 'font-normal text-ink',
  text: 'font-normal text-mute',
}

/** "50,0 % ≈ 25,76 Rm" → "50,0" (number), " %" (unit), " ≈ " (text), "25,76" (number), " Rm" (unit), so that a card can set them apart. */
export function numberParts(line: string): LinePart[] {
  const parts: LinePart[] = []
  let end = 0
  for (const match of line.matchAll(NUMBER_WITH_UNIT)) {
    if (match.index > end) parts.push({ text: line.slice(end, match.index), kind: 'text' })
    parts.push({ text: match[1]!, kind: 'number' })
    if (match[2]) parts.push({ text: match[2], kind: 'unit' })
    end = match.index + match[0].length
  }
  if (end < line.length) parts.push({ text: line.slice(end), kind: 'text' })
  return parts
}
