import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import type { DashboardResponse, DashboardWeeksSection } from '@/api/contract'
import dashboardFixture from '@v29/shared/fixtures/dashboard-response.json' with { type: 'json' }

import WeeklyBeamsChart from '@/components/WeeklyBeamsChart.vue'
import WeeklyStemsChart from '@/components/WeeklyStemsChart.vue'
import { stubBrowser } from './popup'

const fixture = (dashboardFixture as DashboardResponse).sections
const [stemsFixture, beamsFixture] = [fixture[1], fixture[3]] as [
  DashboardWeeksSection,
  DashboardWeeksSection,
]

/** Five weeks, KW 43 to 47: large / small beams 2 / 2, 3 / 1, 1 / 0, 4 / 0, 1 / 2 and one stem a week, two in the current one. */
const five: DashboardWeeksSection['weeks'] = [
  { week_start: '2026-10-19', large: 2, small: 2, stems: 1 },
  { week_start: '2026-10-26', large: 3, small: 1, stems: 1 },
  { week_start: '2026-11-02', large: 1, small: 0, stems: 1 },
  { week_start: '2026-11-09', large: 4, small: 0, stems: 1 },
  { week_start: '2026-11-16', large: 1, small: 2, stems: 2 },
]
/** Sixteen weeks from 3 Aug, more than fit in a row; the fifth without a beam. */
const sixteen: DashboardWeeksSection['weeks'] = Array.from({ length: 16 }, (_, index) => ({
  week_start: new Date(Date.UTC(2026, 7, 3 + index * 7)).toISOString().slice(0, 10),
  large: index === 4 ? 0 : 2 + index,
  small: index === 4 ? 0 : index % 4,
  stems: index === 4 ? 0 : 1,
}))

const stemsChart = (weeks: DashboardWeeksSection['weeks'], average: number | null = 1) =>
  mount(WeeklyStemsChart, {
    props: { section: { ...stemsFixture, weeks, average_per_week: average } },
    attachTo: document.body,
  })
const beamsChart = (weeks: DashboardWeeksSection['weeks'], average: number | null = 3.25) =>
  mount(WeeklyBeamsChart, {
    props: { section: { ...beamsFixture, weeks, average_per_week: average } },
    attachTo: document.body,
  })
const squeezed = (text: string) => text.replace(/\s+/g, ' ').trim()

enableAutoUnmount(afterEach)
beforeEach(() => stubBrowser())
afterEach(() => vi.restoreAllMocks())

describe('weekly chart of the beams', () => {
  it('is a card of its own with the title in it', () => {
    const wrapper = beamsChart(five)

    expect(wrapper.classes()).toContain('card')
    expect(wrapper.get('h2').text()).toBe('Gesägte Balken pro Woche')
  })

  it('draws a column per week with the sum above, the label below and the current week as "bis heute"', () => {
    const wrapper = beamsChart(five)

    const columns = wrapper.findAll('ol > li')
    expect(
      columns.map((column) =>
        ['.font-bold', '.font-semibold', '.text-caption']
          .map((part) => column.get(part).text())
          .join(' | '),
      ),
    ).toEqual([
      '4 | KW 43 | 19.–25.10.',
      '4 | KW 44 | 26.10.–1.11.',
      '1 | KW 45 | 2.–8.11.',
      '4 | KW 46 | 9.–15.11.',
      '3 | KW 47 | bis heute',
    ])
    // large below (black), small above (grey)
    const bars = columns[0]!.findAll('span.block[class*="bg-"]')
    expect(bars.map((bar) => bar.classes()[1])).toEqual(['bg-beam-small', 'bg-beam-large'])
    expect(squeezed(wrapper.get('ul').text())).toBe(
      '14×14 (groß)10×14 (klein) Ø 3,3 pro Woche (letzte 4 Wochen)',
    )
  })

  it('writes two lines above a column: the sum, and large / small with both numbers, none for an empty week', () => {
    const wrapper = beamsChart([
      { week_start: '2026-11-02', large: 3, small: 2, stems: 1 },
      { week_start: '2026-11-09', large: 15, small: 0, stems: 2 },
      { week_start: '2026-11-16', large: 0, small: 0, stems: 0 },
    ])

    const lines = wrapper
      .findAll('ol > li')
      .map((column) => [
        column.get('.font-bold').text(),
        column.find('[data-split]').exists() ? column.get('[data-split]').text() : null,
      ])
    expect(lines).toEqual([
      ['5', '3 / 2'],
      ['15', '15 / 0'],
      ['0', null],
    ])
    const [large, small] = wrapper.get('[data-split]').findAll('span')
    expect(large!.classes()).toEqual(['font-bold', 'text-body'])
    expect(small!.classes()).toEqual(['text-beam-small-text'])
  })

  it('lists every value in the label of the chart', () => {
    const label = beamsChart(five).get('[role=img]').attributes('aria-label')!

    expect(label).toContain(
      'KW 43 (19.–25.10.): 4 insgesamt, 2 Balken 14×14 (groß), 2 Balken 10×14 (klein)',
    )
    expect(label).toContain(
      'KW 47 (bis heute): 3 insgesamt, 1 Balken 14×14 (groß), 2 Balken 10×14 (klein)',
    )
    expect(label).toContain('Durchschnitt 3,3 pro Woche (letzte 4 Wochen)')
  })

  it('draws the average over the whole width', () => {
    const wrapper = beamsChart(sixteen)

    expect(wrapper.findAll('ol > li')).toHaveLength(16)
    expect(wrapper.findAll('svg[data-average] line')).toHaveLength(1)
    expect(wrapper.findAll('ol > li')[4]!.text()).toContain('0')
  })

  it('has no line and no legend entry for the average without a completed week', () => {
    const wrapper = beamsChart([{ week_start: '2026-11-16', large: 1, small: 0, stems: 1 }], null)

    expect(wrapper.find('svg[data-average]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Ø')
    expect(wrapper.get('ol').text()).toContain('bis heute')
  })
})

describe('weekly chart of the stems', () => {
  it('is a card of its own with the title in it', () => {
    const wrapper = stemsChart(five)

    expect(wrapper.classes()).toContain('card')
    expect(wrapper.get('h2').text()).toBe('Bearbeitete Stämme pro Woche')
  })

  it('draws one black column per week with the number above it, the average and a lower chart than the beams', () => {
    const wrapper = stemsChart(five)

    expect(
      wrapper
        .findAll('ol > li')
        .map((column) => [
          column.get('.font-bold').text(),
          column.get('.font-semibold').text(),
          column.find('[data-split]').exists(),
        ]),
    ).toEqual([
      ['1', 'KW 43', false],
      ['1', 'KW 44', false],
      ['1', 'KW 45', false],
      ['1', 'KW 46', false],
      ['2', 'KW 47', false],
    ])
    expect(
      wrapper.findAll('ol > li')[0]!.findAll('span.block[class*="bg-"]')[0]!.classes(),
    ).toContain('bg-ink')
    expect(squeezed(wrapper.get('ul').text())).toBe(
      'Gesägt oder nicht sägbar Ø 1,0 pro Woche (letzte 4 Wochen)',
    )
    expect(wrapper.find('svg[data-average]').exists()).toBe(true)
    // about two thirds of the height of the beams
    expect(wrapper.get('ol > li > div').attributes('style')).toContain('height: 132px')
    expect(beamsChart(five).get('ol > li > div').attributes('style')).toContain('height: 204px')
  })

  it('lists every week in the label of the chart', () => {
    const label = stemsChart(five).get('[role=img]').attributes('aria-label')!

    expect(label).toContain('KW 43 (19.–25.10.): 1 Stamm; KW 44')
    expect(label).toContain('KW 47 (bis heute): 2 Stämme')
    expect(label).toContain('Durchschnitt 1,0 pro Woche (letzte 4 Wochen)')
  })
})

describe('scrolling', () => {
  const scrollBy = vi.fn()
  const scrolled = (left: number) => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(1400)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
    vi.spyOn(Element.prototype, 'scrollLeft', 'get').mockReturnValue(left)
    vi.spyOn(Element.prototype, 'scrollLeft', 'set').mockImplementation(() => {})
  }
  const arrow = (wrapper: ReturnType<typeof beamsChart>, side: 'links' | 'rechts') =>
    wrapper.find(`button[aria-label="Gesägte Balken pro Woche: nach ${side} scrollen"]`)

  beforeEach(() => {
    scrollBy.mockClear()
    // jsdom does not scroll elements
    Object.defineProperty(Element.prototype, 'scrollBy', { value: scrollBy, configurable: true })
  })
  afterEach(() => {
    delete (Element.prototype as { scrollBy?: unknown }).scrollBy
  })

  it('starts at the current week and fades the older weeks out while they are hidden', async () => {
    const wrote: number[] = []
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(1400)
    vi.spyOn(Element.prototype, 'scrollLeft', 'set').mockImplementation((value) => {
      wrote.push(value)
    })
    vi.spyOn(Element.prototype, 'scrollLeft', 'get').mockReturnValue(1000)
    const wrapper = beamsChart(sixteen)
    await flushPromises()

    expect(wrote).toContain(1400)
    expect(wrapper.find('[data-fade]').exists()).toBe(true)

    vi.spyOn(Element.prototype, 'scrollLeft', 'get').mockReturnValue(0)
    await wrapper.get('.overflow-x-auto').trigger('scroll')
    expect(wrapper.find('[data-fade]').exists()).toBe(false)
  })

  it('has no arrows and no fade while the columns fit', async () => {
    const wrapper = beamsChart(five)
    await flushPromises()

    expect(wrapper.find('button[aria-label$="scrollen"]').exists()).toBe(false)
    expect(wrapper.find('[data-fade]').exists()).toBe(false)
  })

  it('gives each chart two arrows of its own', async () => {
    scrolled(1000)
    const wrapper = stemsChart(sixteen)
    await flushPromises()

    expect(
      wrapper
        .findAll('button[aria-label$="scrollen"]')
        .map((button) => button.attributes('aria-label')),
    ).toEqual([
      'Bearbeitete Stämme pro Woche: nach links scrollen',
      'Bearbeitete Stämme pro Woche: nach rechts scrollen',
    ])
  })

  it('starts with "right" disabled at the current week, and "left" scrolls back by 60 % of the width', async () => {
    scrolled(1000)
    const wrapper = beamsChart(sixteen)
    await flushPromises()

    expect(arrow(wrapper, 'links').attributes('disabled')).toBeUndefined()
    expect(arrow(wrapper, 'rechts').attributes('disabled')).toBeDefined()
    await arrow(wrapper, 'links').trigger('click')
    expect(scrollBy).toHaveBeenCalledWith({ left: -240, behavior: 'smooth' })
  })

  it('disables "left" at the oldest week, and "right" scrolls forward', async () => {
    scrolled(0)
    const wrapper = beamsChart(sixteen)
    await flushPromises()
    await wrapper.get('.overflow-x-auto').trigger('scroll')

    expect(arrow(wrapper, 'links').attributes('disabled')).toBeDefined()
    expect(arrow(wrapper, 'rechts').attributes('disabled')).toBeUndefined()
    await arrow(wrapper, 'rechts').trigger('click')
    expect(scrollBy).toHaveBeenCalledWith({ left: 240, behavior: 'smooth' })
  })

  it('scrolls without animation when the system asks for less motion', async () => {
    scrolled(0)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const wrapper = beamsChart(sixteen)
    await flushPromises()
    await wrapper.get('.overflow-x-auto').trigger('scroll')

    await arrow(wrapper, 'rechts').trigger('click')
    expect(scrollBy).toHaveBeenCalledWith({ left: 240, behavior: 'auto' })
  })
})
