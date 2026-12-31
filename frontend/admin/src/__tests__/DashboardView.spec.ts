import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import type {
  DashboardAlertSection,
  DashboardCardsSection,
  DashboardDiameterSection,
  DashboardMissingMidDiameterSection,
  DashboardResponse,
  DashboardUnsyncedDevicesSection,
  DashboardWeeksSection,
} from '@/api/contract'
import dashboardFixture from '@v29/shared/fixtures/dashboard-response.json' with { type: 'json' }
import missingFixture from '@v29/shared/fixtures/dashboard-missing-mid-diameter.json' with { type: 'json' }
import unsyncedFixture from '@v29/shared/fixtures/dashboard-unsynced-devices.json' with { type: 'json' }

import { user } from '@/auth'
import { createAdminRouter } from '@/router'
import App from '../App.vue'
import { fakeApi } from './fakeApi'
import { popup, pressEscape, stubBrowser } from './popup'

const CODE = 'K7QM-4XHT-9RDP'
const fixture = dashboardFixture as DashboardResponse
const unsynced = unsyncedFixture as DashboardUnsyncedDevicesSection
const missing = missingFixture as DashboardMissingMidDiameterSection
const roundWood = fixture.sections[0] as DashboardCardsSection
const byDiameter = fixture.sections[4] as DashboardDiameterSection
const weeklyStems = fixture.sections[1] as DashboardWeeksSection

async function open(prepare: (api: ReturnType<typeof fakeApi>) => void = () => {}) {
  const api = fakeApi({ [CODE]: 'admin' })
  prepare(api)
  const router = createAdminRouter(createMemoryHistory())
  await router.push('/insights/login')
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
  await flushPromises()
  await wrapper.get('input').setValue(CODE)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  return { api, wrapper }
}

const squeezed = (text: string) => text.replace(/\s+/g, ' ').trim()
const sectionOf = (wrapper: VueWrapper, heading: string) =>
  wrapper.findAll('section').find((section) => section.get('h2').text() === heading)!
const cardsOf = (wrapper: VueWrapper, heading: string) =>
  sectionOf(wrapper, heading).findAll('dl > div')
const cells = (wrapper: VueWrapper, heading: string) =>
  cardsOf(wrapper, heading).map((cell) =>
    squeezed(
      cell
        .findAll('dt, dd')
        .map((part) => part.text())
        .join(' '),
    ),
  )

enableAutoUnmount(afterEach)
beforeEach(() => {
  user.value = null
  stubBrowser()
})
beforeEach(() => vi.setSystemTime(new Date('2026-11-19T12:00:00Z')))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('dashboard', () => {
  it('is the page after signing in, with the time of the last sync and the cards of each section', async () => {
    const { wrapper } = await open()

    expect(wrapper.get('h1').text()).toBe('Dashboard')
    expect(wrapper.get('h1').element.nextElementSibling!.textContent).toContain(
      'Letzter Sync: vor 1 Std.',
    )
    expect(wrapper.findAll('h2').map((h2) => h2.text())).toEqual([
      'Rundholz',
      'Bearbeitete Stämme pro Woche',
      'Schnittholz',
      'Gesägte Balken pro Woche',
      'Stämme nach Mittendurchmesser',
    ])
    expect(sectionOf(wrapper, 'Rundholz').get('p').text()).toBe('In Stämmen und Raummetern (Rm)')
    expect(cells(wrapper, 'Rundholz')).toEqual([
      'Gepoltert 5 Stämme 10,00 Rm',
      'Gesägt 3 Stämme 60,0 % der gepolterten',
      'Nicht sägbar 1 Stamm 20,0 % der gepolterten',
      'Rundholz bearbeitet 1,12 fm 4 bearbeitete Stämme',
      'Rm bearbeitet 10,00 Rm 100,0 % der gepolterten Rm',
      'Tempo 1,5 Stämme / Woche ≈ 3,75 Rm / Woche',
      'Vorrat reicht bis ca. KW 48 1 Stamm ≈ 0,00 Rm offen',
    ])
    expect(cells(wrapper, 'Schnittholz')).toEqual([
      'Gesägt gesamt 6 Balken 0,46 m³ · aus 3 Stämmen',
      '14×14 (groß) 3 Balken 50 % der Balken',
      '10×14 (klein) 3 Balken 50 % der Balken',
      'Ausbeute 32,1 % groß 22,9 % klein · 55,0 % gesamt',
    ])
  })

  describe('weekly charts', () => {
    const chartOf = (wrapper: VueWrapper, title: string) =>
      wrapper.findAll('main > div.card').find((chart) => chart.get('h2').text() === title)!

    it('stand as cards directly below the cards of their section, with the room of a row of cards', async () => {
      const { wrapper } = await open()

      const children = [...wrapper.get('main').element.children].map(
        (child) => child.querySelector('h2')?.textContent,
      )
      expect(children.slice(1)).toEqual([
        'Rundholz',
        'Bearbeitete Stämme pro Woche',
        'Schnittholz',
        'Gesägte Balken pro Woche',
        'Stämme nach Mittendurchmesser',
      ])
      const stems = chartOf(wrapper, 'Bearbeitete Stämme pro Woche')
      expect(stems.classes()).toEqual(expect.arrayContaining(['card', 'mt-4']))
      expect(stems.element.previousElementSibling!.getAttribute('aria-labelledby')).toBe(
        'section-round_wood',
      )
      expect(chartOf(wrapper, 'Gesägte Balken pro Woche').classes()).toContain('mt-4')
      expect(sectionOf(wrapper, 'Schnittholz').classes()).toContain('mt-10')
      // no heading of their own above the card: the title is in it
      expect(wrapper.findAll('main > section h2').map((h2) => h2.text())).toEqual([
        'Rundholz',
        'Schnittholz',
        'Stämme nach Mittendurchmesser',
      ])
    })

    it('draw the weeks over all piles from the answer', async () => {
      const { wrapper } = await open()

      const stems = chartOf(wrapper, 'Bearbeitete Stämme pro Woche')
      expect(stems.findAll('ol > li').map((column) => column.get('.font-bold').text())).toEqual(
        weeklyStems.weeks.map((week) => String(week.stems)),
      )
      expect(squeezed(stems.get('ul').text())).toBe(
        'Gesägt oder nicht sägbar Ø 1,5 pro Woche (letzte 4 Wochen)',
      )
      const beams = chartOf(wrapper, 'Gesägte Balken pro Woche')
      expect(beams.findAll('ol > li').map((column) => column.get('.font-bold').text())).toEqual([
        '1',
        '1',
        '4',
      ])
      expect(squeezed(beams.get('ul').text())).toBe(
        '14×14 (groß)10×14 (klein) Ø 1,0 pro Woche (letzte 4 Wochen)',
      )
    })

    it('are left out while no stem is processed', async () => {
      const empty = (section: DashboardWeeksSection) => ({
        ...section,
        weeks: [],
        average_per_week: null,
      })
      const { wrapper } = await open((api) =>
        api.setDashboard({
          ...fixture,
          sections: fixture.sections.map((section) =>
            section.type === 'weekly_stems' || section.type === 'weekly_beams'
              ? empty(section)
              : section,
          ),
        }),
      )

      expect(wrapper.findAll('h2').map((h2) => h2.text())).toEqual([
        'Rundholz',
        'Schnittholz',
        'Stämme nach Mittendurchmesser',
      ])
    })
  })

  it('starts a row, frames the highlighted card and marks the beam sizes as the server says', async () => {
    const { wrapper } = await open()
    const card = (heading: string, label: string) =>
      cardsOf(wrapper, heading).find((card) => card.get('dt').text() === label)!

    expect(card('Rundholz', 'Rm bearbeitet').classes()).toContain('sm:col-start-1')
    expect(
      cardsOf(wrapper, 'Rundholz').filter((card) => card.classes('sm:col-start-1')),
    ).toHaveLength(1)
    expect(card('Rundholz', 'Vorrat reicht bis ca.').classes()).toContain('border-accent')
    expect(card('Rundholz', 'Gepoltert').classes()).not.toContain('border-accent')
    expect(card('Schnittholz', '14×14 (groß)').get('dt > [aria-hidden]').classes()).toContain(
      'bg-beam-large',
    )
    expect(card('Schnittholz', '10×14 (klein)').get('dt > [aria-hidden]').classes()).toContain(
      'bg-beam-small',
    )
    expect(card('Schnittholz', 'Ausbeute').find('dt > [aria-hidden]').exists()).toBe(false)
  })

  it('shows a further section without knowing it, and no sync line without events', async () => {
    const sorting: DashboardCardsSection = {
      type: 'cards',
      key: 'sorting',
      label: 'Sortieren',
      description: null,
      cards: [
        {
          ...roundWood.cards[0]!,
          key: 'sorted',
          label: 'Sortiert',
          value: '1.300',
          secondary: null,
        },
        { ...roundWood.cards[5]!, value: '–', unit: null, secondary: null },
      ],
    }
    const { wrapper } = await open((api) =>
      api.setDashboard({ last_sync_at: null, sections: [...fixture.sections, sorting] }),
    )

    expect(wrapper.findAll('h2').map((h2) => h2.text())).toEqual([
      'Rundholz',
      'Bearbeitete Stämme pro Woche',
      'Schnittholz',
      'Gesägte Balken pro Woche',
      'Stämme nach Mittendurchmesser',
      'Sortieren',
    ])
    expect(cells(wrapper, 'Sortieren')).toEqual(['Sortiert 1.300 Stämme', 'Tempo –'])
    expect(sectionOf(wrapper, 'Sortieren').get('[role=img]').attributes('aria-label')).toBe(
      'nicht berechenbar',
    )
    expect(sectionOf(wrapper, 'Sortieren').find('p').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Letzter Sync')
  })

  it('opens the formula under the info button, one at a time', async () => {
    const { wrapper } = await open()
    const info = (name: string) => wrapper.get(`button[aria-label="Formel für ${name} anzeigen"]`)

    await info('Ausbeute').trigger('click')
    expect(squeezed(popup()!.textContent!)).toBe(
      'So wird Ausbeute berechnet' +
        'Formelgroß: Schnittholz der großen Balken ÷ Rundholz der gesägten Stämme; klein: Schnittholz der kleinen Balken ÷ Rundholz der gesägten Stämme; gesamt: Schnittholz ÷ Rundholz der gesägten Stämme. Groß ist ein Stück, dessen kleinere Querschnittsseite mindestens 12 cm misst (14×14), klein ein schmaleres (10×14).' +
        'Eingesetztgroß: 0,27 m³ ÷ 0,83 fm; klein: 0,19 m³ ÷ 0,83 fm; gesamt: 0,46 m³ ÷ 0,83 fm; 3 gesägte Stämme' +
        'Ergebnis32,1 % groß' +
        'Nur gesägte Stämme gehen ein. Als gesägt zählt ein Stamm, wenn Gesägt angehakt ist, Balken vorhanden sind oder Gesägter Querschnitt erfasst ist. Stämme mit Häkchen bei Nicht sägbar zählen nicht. Stücke ohne lesbaren Querschnitt zählen nur in gesamt, groß + klein kann also kleiner sein als gesamt.',
    )

    await info('Nicht sägbar').trigger('click')
    expect(document.querySelectorAll('[role=dialog]')).toHaveLength(1)
    expect(squeezed(popup()!.textContent!)).toContain('Ergebnis1 Stamm')

    pressEscape()
    await flushPromises()
    expect(popup()).toBeNull()
  })

  it('reports a failing request and tries again', async () => {
    const { api, wrapper } = await open((api) => api.failDashboard())

    expect(wrapper.get('[role=alert]').text()).toContain('Auf dem Server ist etwas schiefgelaufen.')

    api.failDashboard(false)
    await wrapper.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(cells(wrapper, 'Rundholz')).toHaveLength(7)
  })

  describe('stems by diameter', () => {
    const table = (wrapper: VueWrapper) => wrapper.get('table')
    const rows = (wrapper: VueWrapper) =>
      table(wrapper)
        .findAll('tbody tr')
        .map((row) =>
          row
            .findAll('th, td')
            .map((cell) => squeezed(cell.text()))
            .join(' | '),
        )
    const diameters = (wrapper: VueWrapper) =>
      table(wrapper)
        .findAll('tbody th')
        .map((th) => squeezed(th.text()))
    const header = (wrapper: VueWrapper, label: string) =>
      table(wrapper)
        .findAll('thead th')
        .find((th) => th.text() === label)!
    const sortBy = (wrapper: VueWrapper, label: string) =>
      header(wrapper, label).get('button').trigger('click')

    it('shows the notes as terms behind the info button, the classes by diameter descending and the row without diameter last', async () => {
      const { wrapper } = await open()

      expect(table(wrapper).element.closest('section')!.querySelector('dl')).toBeNull()
      await wrapper
        .get('button[aria-label="Erklärung zeigen: Stämme nach Mittendurchmesser"]')
        .trigger('click')
      const notes = popup()!
      expect([...notes.querySelectorAll('dt')].map((dt) => dt.textContent)).toEqual([
        'Stämme',
        'Durchmesser',
        'Klassen',
        'Ausbeute',
        'Balken je Stamm',
        'Groß und klein',
        'Nicht sägbar',
      ])
      expect([...notes.querySelectorAll('dd')].map((dd) => dd.textContent)).toEqual(
        byDiameter.notes.map((note) => note.text),
      )
      pressEscape()
      await flushPromises()
      expect(popup()).toBeNull()

      expect(rows(wrapper)).toEqual([
        '38–39 cm | 62,1 % | 1 1 Stamm | 14×14 je Stamm 2,0 | 10×14 je Stamm 2,0 | ',
        '36–37 cm | Ausbeute – | 0 0 Stämme | 14×14 je Stamm – | 10×14 je Stamm – | ',
        '34–35 cm | Ausbeute – | 0 0 Stämme | 14×14 je Stamm – | 10×14 je Stamm – | ',
        '32–33 cm | 26,1 % | 1 1 Stamm | 14×14 je Stamm 1,0 | 10×14 je Stamm 0,0 | ',
        '30–31 cm | Ausbeute – | 1(1) 1 Stamm (1 nicht sägbar) | 14×14 je Stamm – | 10×14 je Stamm – | ',
        'Kein ⌀ |  | 11 Stamm |  |  | ',
      ])
      expect(
        table(wrapper)
          .findAll('thead th')
          .map((th) => th.text()),
      ).toEqual([
        'Durchmesser',
        'Ausbeute',
        'Stämme (nicht sägbar)',
        'Balken 14×14 je Stamm',
        'Balken 10×14 je Stamm',
        'Stammliste',
      ])
      expect(table(wrapper).element.closest('section')!.querySelector('ul')!.textContent).toMatch(
        /Schnittholz\s*Verschnitt \(Rinde, Schwarten, Späne\)/,
      )
      expect(header(wrapper, 'Durchmesser').attributes('aria-sort')).toBe('descending')
      expect(header(wrapper, 'Ausbeute').attributes('aria-sort')).toBeUndefined()
    })

    it('has an arrow per row with stems that opens the list of those stems, and none for an empty class', async () => {
      const { wrapper } = await open()

      const links = table(wrapper)
        .findAll('tbody a')
        .map((link) => [link.attributes('aria-label'), link.attributes('href')])
      expect(links).toEqual([
        [
          'Stämme 38–39 cm in der Stammliste zeigen',
          '/insights/stems?Mittendurchmesser=38&Bearbeitet=yes',
        ],
        [
          'Stämme 32–33 cm in der Stammliste zeigen',
          '/insights/stems?Mittendurchmesser=32&Bearbeitet=yes',
        ],
        [
          'Stämme 30–31 cm in der Stammliste zeigen',
          '/insights/stems?Mittendurchmesser=30&Bearbeitet=yes',
        ],
        [
          'Stämme ohne Durchmesser in der Stammliste zeigen',
          '/insights/stems?Mittendurchmesser=none&Bearbeitet=yes',
        ],
      ])
      // the rows of the empty classes 36–37 and 34–35 have no arrow
      expect(
        table(wrapper)
          .findAll('tbody tr')
          .map((row) => row.findAll('a').length),
      ).toEqual([1, 0, 0, 1, 1, 1])
    })

    it('makes the whole row the click area of its one link, and rows without a link plain', async () => {
      const { wrapper } = await open()

      const rows = table(wrapper).findAll('tbody tr')
      // a row with stems is the positioning box of its stretched link; a row without has neither link nor hover
      expect(rows.map((row) => row.findAll('a').length)).toEqual([1, 0, 0, 1, 1, 1])
      const [linked, plain] = [
        rows.filter((row) => row.find('a').exists()),
        rows.filter((row) => !row.find('a').exists()),
      ]
      for (const row of rows) expect(row.classes()).toContain('relative')
      for (const row of linked) {
        expect(row.classes()).toEqual(expect.arrayContaining(['cursor-pointer', 'hover:bg-well']))
        expect(row.get('a').classes()).toContain('after:inset-0')
      }
      for (const row of plain) {
        expect(row.classes()).not.toContain('cursor-pointer')
        expect(row.classes()).not.toContain('hover:bg-well')
      }
    })

    it('opens the stem list with the two filters as chips', async () => {
      const { wrapper } = await open()

      await table(wrapper)
        .get('a[aria-label="Stämme 32–33 cm in der Stammliste zeigen"]')
        .trigger('click')
      await flushPromises()

      expect(wrapper.get('h1').text()).toBe('Stämme')
      expect(wrapper.findAll('[data-chip]').map((chip) => squeezed(chip.text()))).toEqual([
        'Bearbeitet: ja',
        'Mittendurchmesser: 32–33 cm',
      ])
    })

    it('names the stems and the unsawable ones among them for screen readers', async () => {
      const { wrapper } = await open()

      const labels = table(wrapper)
        .findAll('tbody tr:not(:last-child)')
        .map((row) => row.get('td:nth-child(3) [role=img]').attributes('aria-label'))
      expect(labels).toEqual([
        '1 Stamm',
        '0 Stämme',
        '0 Stämme',
        '1 Stamm',
        '1 Stamm, davon 1 nicht sägbar',
      ])
    })

    it('draws the dark part of each bar as wide as the percentage beside it, and none without a sawn stem', async () => {
      const { wrapper } = await open()

      const bars = table(wrapper).findAll('[aria-label^="Ausbeute"]')
      expect(
        bars.map((bar) => [
          bar.attributes('aria-label'),
          Number.parseFloat(bar.get('span').attributes('style')!.replace('width: ', '')).toFixed(1),
        ]),
      ).toEqual([
        ['Ausbeute 62,1\u00a0%', '62.1'],
        ['Ausbeute 26,1\u00a0%', '26.1'],
      ])
    })

    it('sorts on every column, a click turns the direction, the row without diameter stays last', async () => {
      const { wrapper } = await open()

      await sortBy(wrapper, 'Durchmesser')
      expect(header(wrapper, 'Durchmesser').attributes('aria-sort')).toBe('ascending')
      expect(diameters(wrapper)).toEqual([
        '30–31 cm',
        '32–33 cm',
        '34–35 cm',
        '36–37 cm',
        '38–39 cm',
        'Kein ⌀',
      ])

      // another column starts descending; equal counts by diameter descending
      await sortBy(wrapper, 'Stämme (nicht sägbar)')
      expect(header(wrapper, 'Stämme (nicht sägbar)').attributes('aria-sort')).toBe('descending')
      expect(header(wrapper, 'Durchmesser').attributes('aria-sort')).toBeUndefined()
      expect(diameters(wrapper)).toEqual([
        '38–39 cm',
        '32–33 cm',
        '30–31 cm',
        '36–37 cm',
        '34–35 cm',
        'Kein ⌀',
      ])
      await sortBy(wrapper, 'Stämme (nicht sägbar)')
      expect(diameters(wrapper)).toEqual([
        '36–37 cm',
        '34–35 cm',
        '38–39 cm',
        '32–33 cm',
        '30–31 cm',
        'Kein ⌀',
      ])

      // "–" last in both directions
      await sortBy(wrapper, 'Ausbeute')
      expect(diameters(wrapper)).toEqual([
        '38–39 cm',
        '32–33 cm',
        '36–37 cm',
        '34–35 cm',
        '30–31 cm',
        'Kein ⌀',
      ])
      await sortBy(wrapper, 'Ausbeute')
      expect(header(wrapper, 'Ausbeute').attributes('aria-sort')).toBe('ascending')
      expect(diameters(wrapper)).toEqual([
        '32–33 cm',
        '38–39 cm',
        '36–37 cm',
        '34–35 cm',
        '30–31 cm',
        'Kein ⌀',
      ])

      for (const label of ['Balken 14×14 je Stamm', 'Balken 10×14 je Stamm']) {
        await sortBy(wrapper, label)
        expect(diameters(wrapper)).toEqual([
          '38–39 cm',
          '32–33 cm',
          '36–37 cm',
          '34–35 cm',
          '30–31 cm',
          'Kein ⌀',
        ])
        await sortBy(wrapper, label)
        expect(diameters(wrapper)).toEqual([
          '32–33 cm',
          '38–39 cm',
          '36–37 cm',
          '34–35 cm',
          '30–31 cm',
          'Kein ⌀',
        ])
      }
    })

    it('has no row without diameter if every stem has one', async () => {
      const { wrapper } = await open((api) =>
        api.setDashboard({ ...fixture, sections: [{ ...byDiameter, without_diameter: 0 }] }),
      )

      expect(diameters(wrapper)).not.toContain('Kein ⌀')
    })
  })
})

describe('card "Länger nicht synchronisiert"', () => {
  // The fixture is as the backend test builds it, at this time: two days after the first entry
  beforeEach(() => vi.setSystemTime(new Date('2026-11-21T12:00:00Z')))
  const card = (wrapper: VueWrapper) => sectionOf(wrapper, 'Länger nicht synchronisiert')
  const rows = (wrapper: VueWrapper) =>
    card(wrapper)
      .findAll('tbody tr')
      .map((row) => row.findAll('td').map((cell) => squeezed(cell.text())))

  async function openWithDevices(section: DashboardUnsyncedDevicesSection = unsynced) {
    return open((api) => api.setDashboard({ ...fixture, sections: [section, ...fixture.sections] }))
  }

  it('is the first section, in a red frame with title and explanation, above Rundholz', async () => {
    const { wrapper } = await openWithDevices()

    expect(wrapper.findAll('h2').map((h2) => h2.text())[0]).toBe('Länger nicht synchronisiert')
    expect(wrapper.findAll('h2').map((h2) => h2.text())[1]).toBe('Rundholz')
    expect(card(wrapper).classes()).toContain('border-alert')
    expect(card(wrapper).get('h2').classes()).toEqual(
      expect.arrayContaining(['text-alert', 'font-bold']),
    )
    expect(card(wrapper).find('h2 svg').exists()).toBe(true)
    expect(card(wrapper).get('p').text()).toBe(
      'Daten liegen seit über 24 Stunden nur auf diesen Geräten.',
    )
  })

  it('has one row per device with the user only in the first row of their devices', async () => {
    const { wrapper } = await openWithDevices()

    expect(
      card(wrapper)
        .findAll('th')
        .map((th) => th.text()),
    ).toEqual(['Nutzer', 'Gerät', 'Einträge', 'Fotos', 'Offen seit', 'Letzter Sync'])
    expect(rows(wrapper)).toEqual([
      [
        'Sägewerk',
        'SM-A515F, Android 13, Chrome',
        'Einträge 4',
        'Fotos 2',
        'Offen seit Do, 09:15',
        'Letzter Sync Do, 08:50',
      ],
      [
        '',
        'iPhone, iOS 18.6, Safari',
        'Einträge 1',
        'Fotos –',
        'Offen seit gestern, 10:00',
        'Letzter Sync unbekannt',
      ],
      [
        'Florian',
        'Unbekanntes Gerät',
        'Einträge –',
        'Fotos 3',
        'Offen seit Do, 15:00',
        'Letzter Sync Mi, 17:30',
      ],
    ])
    const unknown = card(wrapper).findAll('tbody tr')[1]!.findAll('td')[5]!
    expect(unknown.classes()).toContain('text-mute')
  })

  it('is not there without an overdue device', async () => {
    const { wrapper } = await open()

    expect(wrapper.text()).not.toContain('Länger nicht synchronisiert')
  })
})

describe('card "Mittendurchmesser fehlt"', () => {
  const card = (wrapper: VueWrapper) => sectionOf(wrapper, 'Mittendurchmesser fehlt')

  async function openWith(...alerts: DashboardAlertSection[]) {
    return open((api) =>
      api.setDashboard({ ...fixture, sections: [...alerts, ...fixture.sections] }),
    )
  }

  it('shows the description of the server and the stems as links in the format of the plaque', async () => {
    const { wrapper } = await openWith(missing)

    expect(card(wrapper).get('p').text()).toBe(missing.description)
    expect(card(wrapper).find('h2 svg').exists()).toBe(true)
    expect(squeezed(card(wrapper).get('ul').text())).toBe(
      'Stamm 00068, Stamm 00099, Stamm ohne Kennung',
    )
    const links = card(wrapper).findAll('a')
    expect(links.map((link) => link.attributes('href'))).toEqual([
      '/insights/stems/68',
      '/insights/stems/99',
    ])
    expect(links.map((link) => link.text())).toEqual(['00068', '00099'])
  })

  it('lists every stem, without a limit', async () => {
    const stems = Array.from({ length: 120 }, (_, index) => ({ tag: String(index + 1) }))
    const { wrapper } = await openWith({ ...missing, stems })

    expect(card(wrapper).findAll('li')).toHaveLength(120)
  })

  it('stands after the card of the devices, both above the other sections and a small gap apart', async () => {
    vi.setSystemTime(new Date('2026-11-21T12:00:00Z'))
    const { wrapper } = await openWith(unsynced, missing)

    expect(
      wrapper
        .findAll('h2')
        .map((h2) => h2.text())
        .slice(0, 3),
    ).toEqual(['Länger nicht synchronisiert', 'Mittendurchmesser fehlt', 'Rundholz'])
    expect(card(wrapper).classes()).toContain('mt-4')
    expect(sectionOf(wrapper, 'Länger nicht synchronisiert').classes()).not.toContain('mt-4')
    expect(sectionOf(wrapper, 'Rundholz').classes()).toContain('mt-10')
  })

  it('is not there without a hit, and the dashboard starts as before', async () => {
    const { wrapper } = await open()

    expect(wrapper.text()).not.toContain('Mittendurchmesser fehlt')
    expect(wrapper.findAll('h2')[0]!.text()).toBe('Rundholz')
  })
})
