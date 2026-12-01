import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type DOMWrapper } from '@vue/test-utils'
import type { PileCardSection, PileCardsResponse } from '@/api/contract'
import pileCardsFixture from '@v29/shared/fixtures/pile-cards-response.json' with { type: 'json' }

import PileCard from '@/components/PileCard.vue'
import { popup, pressEscape, stubBrowser } from './popup'

const piles = (pileCardsFixture as PileCardsResponse).sections
const [empty, manyBeams, fiveWeeks] = piles as [PileCardSection, PileCardSection, PileCardSection]

const squeezed = (text: string) => text.replace(/\s+/g, ' ').trim()
const figureText = (figure: DOMWrapper<Element>) => [
  figure.get('dt').text(),
  figure.get('dd').text(),
]
const show = (section: PileCardSection) =>
  mount(PileCard, { props: { section }, attachTo: document.body })

enableAutoUnmount(afterEach)
beforeEach(() => stubBrowser())
afterEach(() => vi.restoreAllMocks())

describe('pile card', () => {
  it('has the three piles of the fixture, the newest first: an empty one, a large one and one with five weeks of work', () => {
    expect(piles.map((pile) => pile.beams)).toEqual([
      { large: 0, small: 0 },
      { large: 71, small: 24 },
      { large: 11, small: 5 },
    ])
  })

  it('shows title, subtitle with the map link, progress of a pile', () => {
    const wrapper = show(fiveWeeks)

    expect(wrapper.get('h2').text()).toBe('2601-010145 (Krummes F)')
    expect(squeezed(wrapper.get('[data-subtitle]').text())).toBe(
      '7 Stämme · 51,52 Rm · In OpenStreetMap öffnen',
    )
    const link = wrapper.get('[data-subtitle] a')
    expect(link.attributes('href')).toBe(
      'https://www.openstreetmap.org/?mlat=51.3132&mlon=12.3715#map=16/51.3132/12.3715',
    )
    expect(link.attributes('target')).toBe('_blank')

    const progress = wrapper.get('[data-progress]')
    expect(squeezed(progress.text())).toBe('Fortschritt85,7 %5 gesägt1 nicht sägbar1 offen')
    expect(progress.get('p').classes()).toEqual(
      expect.arrayContaining(['font-bold', 'tabular-nums']),
    )
    expect(progress.get('[role=img]').attributes('aria-label')).toBe(
      '5 gesägt, 1 nicht sägbar, 1 offen',
    )
    // the parts are as wide as their counts
    expect(progress.findAll('[role=img] > span').map((part) => part.attributes('style'))).toEqual([
      'flex: 5 1 0%;',
      'flex: 1 1 0%;',
      'flex: 1 1 0%;',
    ])
  })

  it('shows the beams by size and the sawn timber as three figures under "Ausbeute"', () => {
    const wrapper = show(fiveWeeks)

    const figures = wrapper.findAll('[data-yield] dl > div')
    expect(figures.map(figureText)).toEqual([
      ['14×14 (groß)', '11Stück'],
      ['10×14 (klein)', '5Stück'],
      ['Schnittholz', '1,29fm'],
    ])
    expect(figures.map((figure) => figure.classes())).toEqual([
      expect.arrayContaining(['bg-beam-large']),
      expect.arrayContaining(['bg-beam-small']),
      expect.arrayContaining(['bg-paper', 'border-line']),
    ])
  })

  it('shows 0 beams and a dash for the sawn timber of a pile without a sawn stem', () => {
    const figures = show(empty).findAll('[data-yield] dl > div')

    expect(figures.map(figureText)).toEqual([
      ['14×14 (groß)', '0Stück'],
      ['10×14 (klein)', '0Stück'],
      ['Schnittholz', '–'],
    ])
    expect(figures[2]!.get('[role=img]').attributes('aria-label')).toBe('nicht berechenbar')
  })

  it('says that an empty pile has nothing processed', () => {
    const wrapper = show(empty)

    expect(wrapper.get('h2').text()).toBe('2601-010170 (Lindenallee)')
    expect(squeezed(wrapper.get('[data-subtitle]').text())).toBe('2 Stämme')
    expect(squeezed(wrapper.get('[data-progress]').text())).toBe(
      'Fortschritt0 %Noch kein Stamm verarbeitet',
    )
  })

  it('has no weekly charts: they are on the dashboard', () => {
    const wrapper = show(manyBeams)

    expect(wrapper.find('ol').exists()).toBe(false)
    expect(wrapper.find('button[aria-label$="scrollen"]').exists()).toBe(false)
    expect(wrapper.findAll('h3').map((h3) => h3.text())).toEqual(['Fortschritt', 'Ausbeute'])
    expect(wrapper.text()).not.toContain('pro Woche')
  })

  it('leaves out the volume and the link where the pile has none', () => {
    const wrapper = show({ ...fiveWeeks, stacked_volume: null, latitude: null, longitude: null })

    expect(squeezed(wrapper.get('[data-subtitle]').text())).toBe('7 Stämme')
  })

  it('explains the calculation under the info button', async () => {
    const wrapper = show(fiveWeeks)

    await wrapper
      .get('button[aria-label="Erklärung zeigen: 2601-010145 (Krummes F)"]')
      .trigger('click')
    expect([...popup()!.querySelectorAll('dt')].map((dt) => dt.textContent)).toEqual(
      fiveWeeks.notes.map((note) => note.term),
    )
    pressEscape()
    await flushPromises()
    expect(popup()).toBeNull()
  })
})
