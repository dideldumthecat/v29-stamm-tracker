import type { Attribute, Snapshot } from '@v29/shared/contract'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'

import { user } from '@/auth'
import { createAdminRouter } from '@/router'
import App from '../App.vue'
import { fakeApi } from './fakeApi'
import { popup, pressEscape, stubBrowser } from './popup'
import { snapshotFixture, stemPhotoDays, stemPhotos } from './fakeSnapshot'

const CODE = 'K7QM-4XHT-9RDP'
const donation = vi.hoisted(() => ({ url: '' }))
vi.mock('@/donation', () => ({
  get DONATION_URL() {
    return donation.url
  },
}))

/**
 * Signs in and opens a path. `push` is a step within the administration (so "Zurück" can step back),
 * `replace` stands for a pasted link: the page replaces the one the sign-in led to.
 */
async function open(path: string, how: 'push' | 'replace' = 'push', snapshot?: Snapshot) {
  const api = fakeApi({ [CODE]: 'admin' })
  if (snapshot) api.setSnapshot(snapshot)
  const router = createAdminRouter(createMemoryHistory())
  await router.push('/insights/login')
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
  await flushPromises()
  await wrapper.get('input').setValue(CODE)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  await router[how](path)
  await flushPromises()
  return { api, router, wrapper }
}

const squeezed = (text: string) => text.replace(/\s+/g, ' ').trim()
const section = (wrapper: VueWrapper, heading: string) =>
  heading === 'Fotos'
    ? wrapper.find('section[aria-label="Fotos"]')
    : wrapper.findAll('section, details').find((part) => part.text().startsWith(heading))!
const valueRow = (wrapper: VueWrapper, name: string) =>
  squeezed(
    wrapper.findAll('dt').find((dt) => dt.text() === name)!.element.parentElement!.textContent!,
  )
const photoUrl = (id: string) => `/api/photos/${id}?r=0`
const largePhoto = (wrapper: VueWrapper) =>
  section(wrapper, 'Fotos').get('button[aria-label="Foto vergrößern"]')

enableAutoUnmount(afterEach)
beforeEach(() => {
  // The origin dates and the year marks depend on the current year
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-09T12:00:00Z') })
  user.value = null
  stubBrowser()
  // jsdom has no modal dialogs
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('stem detail', () => {
  it('shows heading, subtitle and the cards, and asks the snapshot and the history anew', async () => {
    const { wrapper, api } = await open('/insights/stems/00104')

    expect(wrapper.get('h1').text()).toBe('00104')
    expect(wrapper.get('main header p').text()).toBe('STAMM')
    expect(
      wrapper.findAll('header ~ div > dl > div').map((row) =>
        row
          .findAll('dt, dd')
          .map((cell) => cell.text())
          .join(' '),
      ),
    ).toEqual([
      'Angelegt von Alex Beispiel 29.10., 11:09',
      'Zuletzt geändert von Aaron Bauer 31.10., 11:50',
    ])
    expect(wrapper.findAll('h2').map((h2) => h2.text())).toEqual([
      'Balken',
      'Kennzahlen',
      'Merkmale',
    ])
    expect(api.calls).toContain('GET /api/insights/snapshot')
    expect(api.calls).toContain('GET /api/insights/activity?tags=104')
    expect(wrapper.text()).not.toContain('Aus Stamm')
  })

  it('lists the values with who and when, the notes as a row with their line breaks', async () => {
    const { wrapper } = await open('/insights/stems/104')
    const values = section(wrapper, 'Merkmale')

    expect(valueRow(wrapper, 'Holzart')).toBe('HolzartStieleicheAlex Beispiel · 29.10.')
    const missing = wrapper.findAll('dt').find((dt) => dt.text() === 'Lieferdatum')!.element
    expect(missing.parentElement!.querySelector('[aria-label="nicht erfasst"]')!.textContent).toBe(
      '–',
    )
    expect(values.text()).not.toContain('Entlastungsschnitt')

    // One row with every note as its own entry, newest first, the source closing each entry
    const entries = wrapper
      .findAll('dt')
      .find((dt) => dt.text() === 'Notiz')!
      .element.parentElement!.querySelectorAll('dd > p')
    expect([...entries].map((entry) => squeezed(entry.textContent!))).toEqual([
      'Zweite Zeile mit UmbruchAaron Bauer · 31.10.',
      'Leichter DrehwuchsAlex Beispiel · 29.10.',
    ])
    expect(entries[0].querySelector('span')!.textContent).toBe('Zweite Zeile\nmit Umbruch')
    expect(wrapper.text()).not.toContain('Notizen')
  })

  it('lists the beams as links with their short info', async () => {
    const { wrapper } = await open('/insights/stems/104')
    const links = section(wrapper, 'Balken').findAll('a')

    expect(links.map((link) => link.attributes('href'))).toEqual([
      '/insights/beams/104-A',
      '/insights/beams/104-B',
      '/insights/beams/104-C',
    ])
    expect(links.map((link) => squeezed(link.text()))).toEqual([
      '00104-Anoch keine eigenen Angaben',
      '00104-Bnoch keine eigenen Angaben',
      '00104-CB · 105x145',
    ])
  })

  it('marks the year in the history and reads it with each date if the points are not in the current year', async () => {
    vi.setSystemTime(new Date('2027-01-05T12:00:00Z'))
    const { wrapper } = await open('/insights/stems/104')
    const history = section(wrapper, 'Verlauf')

    const marks = history.findAll('li[aria-hidden="true"]')
    expect(marks.map((mark) => squeezed(mark.text()))).toEqual(['2026'])
    expect(marks[0].get('time').attributes('datetime')).toBe('2026')
    expect(history.findAll('ol > li:not([aria-hidden])')[0].get('time span').text()).toContain(
      '31.10.2026',
    )
    expect(section(wrapper, 'Merkmale').text()).toContain('Alex Beispiel · 29.10.26')
  })

  it('shows the history as a closed timeline by device time, the stem without a heading, its beams with one', async () => {
    const { wrapper } = await open('/insights/stems/104')
    const history = section(wrapper, 'Verlauf')

    expect(history.element.tagName).toBe('DETAILS')
    expect(history.attributes('open')).toBeUndefined()
    expect(squeezed(history.get('summary').text())).toBe('Verlauf')
    expect(history.get('summary svg').attributes('aria-hidden')).toBe('true')
    const point = history.get('li')
    expect(squeezed(point.get('time').text())).toBe('31.10.11:46')
    expect(point.get('p').text()).toBe('Aaron Bauer')
    expect(history.findAll('li[aria-hidden]')).toHaveLength(0)
    expect(point.text()).not.toContain('übertragen')
    // the stem has its rows; its beams are further rows of the same list (their values are in their own history)
    const lists = history.findAll('dl')
    expect(lists).toHaveLength(1)
    expect(lists[0].findAll('dl > div').map((row) => squeezed(row.text()))).toEqual([
      'Gesägtja',
      'Balken 00104-Aangelegt',
      'Balken 00104-Bangelegt',
      'Balken 00104-Cangelegt',
    ])
    expect(lists[0].attributes('aria-labelledby')).toBe(point.get('p').attributes('id'))
    expect(point.findAll('p').map((p) => squeezed(p.text()))).toEqual(['Aaron Bauer'])
    expect(history.findAll('a').map((link) => link.attributes('href'))).toEqual([
      '/insights/beams/104-A',
      '/insights/beams/104-B',
      '/insights/beams/104-C',
    ])
  })

  it('shows a placeholder that cannot be opened and a dash for the note where there is nothing', async () => {
    const { wrapper } = await open('/insights/beams/104-B')
    const photos = section(wrapper, 'Fotos')
    expect(photos.get('[role=img]').attributes('aria-label')).toBe('Noch keine Fotos')
    expect(photos.findAll('button, img')).toHaveLength(0)
    expect(valueRow(wrapper, 'Notiz')).toBe('Notiz–')
  })
})

describe('beam detail', () => {
  it('shows inherited values as such, links to the stem and has no beam card or foreign history', async () => {
    const { wrapper } = await open('/insights/beams/104-c')

    expect(wrapper.get('h1').text()).toBe('00104-C')
    expect(wrapper.get('main header p').text()).toBe('BALKEN')
    const stem = wrapper
      .findAll('main header a')
      .find((link) => link.text().startsWith('Aus Stamm'))!
    expect(stem.text()).toBe('Aus Stamm 00104')
    expect(stem.attributes('href')).toBe('/insights/stems/104')
    expect(wrapper.findAll('h2').map((h2) => h2.text())).not.toContain('Balken')
    expect(valueRow(wrapper, 'Holzart')).toBe('HolzartStieleicheVom Stamm geerbt')
    const history = section(wrapper, 'Verlauf')
    expect(squeezed(history.get('summary').text())).toBe('Verlauf')
    expect(history.findAll('dl')).toHaveLength(1)
    expect(history.text()).not.toContain('Balken 00104')
  })
})

/** The fixture with the sponsorship attributes, recorded on the items with these tags. */
function sponsored(tags: string[], name?: string): Snapshot {
  const snapshot = structuredClone(snapshotFixture)
  const attribute = (key: string, type: 'boolean' | 'text'): Attribute => ({
    ...snapshot.attributes[0],
    id: key,
    key,
    name: key,
    type,
    options: [],
    is_series: false,
    applies_to: ['stem'],
    active: true,
  })
  snapshot.attributes.push(attribute('sponsorship', 'boolean'), attribute('sponsor_name', 'text'))
  for (const item of snapshot.timber_items.filter((item) => tags.includes(item.tag_number!))) {
    const record = (value: string | boolean) => [
      {
        event_id: `${item.id}-${value}`,
        user_id: item.created_by,
        recorded_at: item.created_at,
        value,
      },
    ]
    item.values.sponsorship = record(true)
    if (name !== undefined) item.values.sponsor_name = record(name)
  }
  return snapshot
}

describe('stem sponsorship', () => {
  const badge = (wrapper: VueWrapper) =>
    wrapper.find('button[aria-label="Erklärung zur Stammpatenschaft anzeigen"]')

  it('shows the badge with the name and leaves both rows out of the values', async () => {
    const { wrapper } = await open(
      '/insights/stems/104',
      'push',
      sponsored(['104'], 'Erika Muster'),
    )

    expect(squeezed(badge(wrapper).text())).toBe('Stammpatenschaft Erika Muster')
    const names = section(wrapper, 'Merkmale')
      .findAll('dt')
      .map((dt) => dt.text())
    expect(names).not.toContain('sponsorship')
    expect(names).not.toContain('sponsor_name')
  })

  it.each([[''], [undefined]])('shows "Anonym" for the name %j', async (name) => {
    const { wrapper } = await open('/insights/stems/104', 'push', sponsored(['104'], name))

    expect(squeezed(badge(wrapper).text())).toBe('Stammpatenschaft Anonym')
  })

  it.each([
    ['/insights/stems/104', []],
    ['/insights/beams/104-C', ['104', '104-C']],
  ])('has no badge on %s with sponsorships on %j', async (path, tags) => {
    const { wrapper } = await open(path, 'push', sponsored(tags, 'Erika Muster'))

    expect(wrapper.find('h1').exists()).toBe(true)
    expect(badge(wrapper).exists()).toBe(false)
  })

  it.each(['', 'https://example.org/spenden'])(
    'explains the sponsorship in a pop-up, with the link only for the address "%s"',
    async (url) => {
      donation.url = url
      const { wrapper } = await open('/insights/stems/104', 'push', sponsored(['104']))

      await badge(wrapper).trigger('click')
      await flushPromises()
      expect(popup()!.textContent).toContain('Spende von 50 €')
      const link = popup()!.querySelector('a')
      expect(link?.getAttribute('href') ?? '').toBe(url)
      expect(link?.getAttribute('target') ?? null).toBe(url ? '_blank' : null)

      pressEscape()
      await flushPromises()
      expect(popup()).toBeNull()
    },
  )
})

describe('route of the kind', () => {
  it('sends a tag of the other kind to the right path, and the wrong path does not stay in the history', async () => {
    const { wrapper, router } = await open('/insights/activity')

    await router.push('/insights/beams/104')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/insights/stems/104')
    expect(router.currentRoute.value.name).toBe('stem')
    expect(wrapper.get('h1').text()).toBe('00104')

    await router.push('/insights/stems/104-A?x=1')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/insights/beams/104-A?x=1')
    expect(router.currentRoute.value.name).toBe('beam')
    expect(wrapper.get('h1').text()).toBe('00104-A')

    // one step back each: first the stem (not /beams/104 or /stems/104-A), then the activity
    router.back()
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/insights/stems/104'))
    router.back()
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/insights/activity'))
  })

  it('replaces the entry of a pasted link instead of adding one', async () => {
    const { router } = await open('/insights/beams/104', 'replace')

    expect(router.currentRoute.value.fullPath).toBe('/insights/stems/104')
    router.back()
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('login'))
  })

  it("leaves what is no tag alone, and takes a tag with zeros on its kind's path", async () => {
    const { router } = await open('/insights/stems/abc')
    expect(router.currentRoute.value.fullPath).toBe('/insights/stems/abc')
    await router.push('/insights/beams/00104')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/insights/stems/104')
  })
})

describe('states', () => {
  it('says so when there is no such stem, beam or tag', async () => {
    const { wrapper } = await open('/insights/stems/999')
    expect(wrapper.get('[role=status] h2').text()).toBe('Waldesruh')
    expect(wrapper.get('[role=status]').text()).toContain('Stamm 999 gibt es nicht (mehr).')
    expect(wrapper.find('h1').exists()).toBe(false)

    await wrapper.vm.$router.push('/insights/beams/104-Z')
    await flushPromises()
    expect(wrapper.text()).toContain('Balken 104-Z gibt es nicht (mehr).')
    await wrapper.vm.$router.push('/insights/stems/abc')
    await flushPromises()
    expect(wrapper.text()).toContain('Stamm abc gibt es nicht (mehr).')
  })

  it('shows the saw blade while loading', async () => {
    const { wrapper, router } = await open('/insights/activity')
    const answer = globalThis.fetch
    let release!: () => void
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      await new Promise<void>((resolve) => (release = resolve))
      return answer(url, init)
    })
    void router.push('/insights/stems/104')
    await vi.waitFor(() => expect(wrapper.find('[role=status]').exists()).toBe(true))

    expect(wrapper.get('[role=status]').text()).toContain('Einen Moment …')
    expect(wrapper.find('[role=status] svg').exists()).toBe(true)
    release()
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('00104')
  })

  it('offers to try again when the server fails', async () => {
    const { wrapper, api } = await open('/insights/activity')
    api.failSnapshot()
    await wrapper.vm.$router.push('/insights/stems/104')
    await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toContain('Hier ist grad der Wurm drin')

    api.failSnapshot(false)
    await wrapper.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('00104')
  })

  it('reports a failing history in its card only', async () => {
    const { wrapper, api } = await open('/insights/activity')
    api.failActivity()
    await wrapper.vm.$router.push('/insights/stems/104')
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('00104')
    expect(section(wrapper, 'Fotos').exists()).toBe(true)
    expect(wrapper.get('[role=alert]').text()).toContain('Der Verlauf konnte nicht geladen werden.')

    api.failActivity(false)
    await wrapper.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(squeezed(section(wrapper, 'Verlauf').get('summary').text())).toBe('Verlauf')
  })
})

describe('key figures', () => {
  beforeEach(stubBrowser)

  const rows = (wrapper: VueWrapper) =>
    section(wrapper, 'Kennzahlen')
      .findAll('dl > div')
      .map((row) => squeezed(row.text()))

  it('comes after Balken (first without beams) and asks the server for the item', async () => {
    const { wrapper, api } = await open('/insights/stems/104')

    const headings = wrapper.findAll('h2').map((h2) => h2.text())
    expect(headings.slice(0, 2)).toEqual(['Balken', 'Kennzahlen'])
    expect(
      api.calls.some((call) =>
        /^GET \/api\/insights\/timber-items\/[^/]+\/key-figures$/.test(call),
      ),
    ).toBe(true)
    expect(rows(wrapper)).toEqual([
      'Rundholz0,502 fmaus 40 × 39 cm und 4,10 m',
      'Schnittholz0,304 m³Summe der 4 Balken',
      'Ausbeute60 % Schnittholz ÷ Rundholz',
      'Mittendurchmesser40–41 cmaus 40 × 39 cm',
    ])

    const beam = await open('/insights/beams/104-A')
    expect(beam.wrapper.findAll('h2')[0]!.text()).toBe('Kennzahlen')
  })

  it('opens the formula under the info button, one at a time, and closes it with Escape', async () => {
    const { wrapper } = await open('/insights/stems/104')
    const info = (name: string) =>
      section(wrapper, 'Kennzahlen').get(`button[aria-label="Formel für ${name} anzeigen"]`)

    expect(info('Rundholz').attributes('aria-expanded')).toBe('false')
    await info('Rundholz').trigger('click')
    expect(info('Rundholz').attributes('aria-expanded')).toBe('true')
    expect(squeezed(popup()!.textContent!)).toBe(
      'So wird Rundholz berechnet' +
        'Formelπ ÷ 4 × Durchmesser groß × Durchmesser klein × Länge' +
        'Eingesetzt0,785 × 0,40 m × 0,39 m × 4,10 m' +
        'Ergebnis0,502 fm' +
        'Vorläufige Formel: Durchmesser mit Rinde, kein Abzug.',
    )

    await info('Schnittholz').trigger('click')
    expect(document.querySelectorAll('[role=dialog]')).toHaveLength(1)
    expect(popup()!.textContent).toContain('So wird Schnittholz berechnet')
    expect(info('Rundholz').attributes('aria-expanded')).toBe('false')

    pressEscape()
    await flushPromises()
    expect(popup()).toBeNull()
  })

  it('reports a failing request in its card only and tries again', async () => {
    const { wrapper, api } = await open('/insights/activity')
    api.failKeyFigures()
    await wrapper.vm.$router.push('/insights/stems/104')
    await flushPromises()

    expect(wrapper.get('h1').text()).toBe('00104')
    expect(wrapper.get('[role=alert]').text()).toContain(
      'Die Kennzahlen konnten nicht geladen werden.',
    )
    expect(section(wrapper, 'Verlauf').exists()).toBe(true)

    api.failKeyFigures(false)
    await wrapper.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(rows(wrapper)).toHaveLength(4)
  })
})

describe('back', () => {
  // history.state.back does not exist in a memory history: stepping back is covered by the E2E test.
  it('links to the activity when the page was opened directly', async () => {
    const { wrapper } = await open('/insights/stems/104', 'replace')
    const back = wrapper.findAll('a').find((link) => link.text() === 'Zurück')!
    expect(back.attributes('href')).toBe('/insights/activity')
  })
})

describe('link from the activity', () => {
  it('turns the tag of a detail card into a link', async () => {
    const { wrapper, router } = await open('/insights/activity?tags=104')
    await wrapper.get('summary').trigger('click')
    const link = wrapper.findAll('article a').find((candidate) => candidate.text() === '00104-C')!
    expect(link.attributes('href')).toBe('/insights/beams/104-C')

    await link.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/insights/beams/104-C')
    expect(wrapper.get('h1').text()).toBe('00104-C')
  })
})

describe('photos', () => {
  it('shows the first photo large and all as thumbnails, the chosen one pressed', async () => {
    const { wrapper } = await open('/insights/stems/104')
    const photos = section(wrapper, 'Fotos')

    expect(largePhoto(wrapper).get('img').attributes('src')).toBe(photoUrl(stemPhotos[0]))
    const thumbs = photos.findAll('button[aria-pressed]')
    expect(thumbs.map((thumb) => thumb.attributes('aria-label'))).toEqual(['Foto 1', 'Foto 2'])
    expect(thumbs.map((thumb) => thumb.attributes('aria-pressed'))).toEqual(['true', 'false'])

    await thumbs[1].trigger('click')
    expect(largePhoto(wrapper).get('img').attributes('src')).toBe(photoUrl(stemPhotos[1]))
    expect(thumbs.map((thumb) => thumb.attributes('aria-pressed'))).toEqual(['false', 'true'])
  })

  it('shows no thumbnails for a single photo, neither on the page nor in the gallery', async () => {
    const { wrapper } = await open('/insights/beams/00104-A')
    expect(section(wrapper, 'Fotos').findAll('button[aria-pressed]')).toHaveLength(0)

    await largePhoto(wrapper).trigger('click')
    expect(wrapper.get('dialog').findAll('button[aria-pressed]')).toHaveLength(0)
  })

  it('names position and recording time of the chosen photo under the large one, also if it is not uploaded', async () => {
    const { wrapper } = await open('/insights/stems/104')
    const photos = section(wrapper, 'Fotos')
    const line = () => photos.get('p.tabular-nums').text()

    expect(line()).toBe(`Foto 1 von 2 · ${stemPhotoDays[0]}`)
    await photos.findAll('button[aria-pressed]')[1].trigger('click')
    expect(line()).toBe(`Foto 2 von 2 · ${stemPhotoDays[1]}`)

    await largePhoto(wrapper).get('img').trigger('error')
    expect(line()).toBe(`Foto 2 von 2 · ${stemPhotoDays[1]}`)
  })

  it('replaces a photo that is not uploaded yet with a placeholder that cannot be opened', async () => {
    const { wrapper } = await open('/insights/stems/104')
    await section(wrapper, 'Fotos').findAll('button[aria-pressed]')[1].trigger('click')
    await largePhoto(wrapper).get('img').trigger('error')

    expect(section(wrapper, 'Fotos').text()).toContain('Foto noch nicht hochgeladen')
    expect(section(wrapper, 'Fotos').find('button[aria-label="Foto vergrößern"]').exists()).toBe(
      false,
    )
  })

  it('opens the gallery at the chosen photo and names the download', async () => {
    const { wrapper } = await open('/insights/stems/104')
    await section(wrapper, 'Fotos').findAll('button[aria-pressed]')[1].trigger('click')
    await largePhoto(wrapper).trigger('click')

    const dialog = wrapper.get('dialog')
    expect(dialog.attributes('open')).toBeDefined()
    expect(squeezed(dialog.get('header p').text())).toBe(
      `Stamm 00104 · Foto 2 von 2 · ${stemPhotoDays[1]}`,
    )
    expect(dialog.get('header p strong').text()).toBe('00104')
    const download = dialog.get('a[download]')
    expect(download.attributes('href')).toBe(photoUrl(stemPhotos[1]))
    expect(download.attributes('download')).toBe('00104-2.jpg')
  })

  it('moves between the photos by arrows, thumbnails and keys and starts at the fit again', async () => {
    const { wrapper } = await open('/insights/stems/104')
    await largePhoto(wrapper).trigger('click')
    const dialog = wrapper.get('dialog')
    const title = () => squeezed(dialog.get('header p').text())
    const previous = dialog.get('button[aria-label="Vorheriges Foto"]')
    const next = dialog.get('button[aria-label="Nächstes Foto"]')

    expect(previous.attributes('disabled')).toBeDefined()
    expect(next.attributes('disabled')).toBeUndefined()
    await next.trigger('click')
    // the day follows the photo shown
    expect(title()).toContain(`Foto 2 von 2 · ${stemPhotoDays[1]}`)
    expect(next.attributes('disabled')).toBeDefined()
    await dialog.trigger('keydown', { key: 'ArrowLeft' })
    expect(title()).toContain(`Foto 1 von 2 · ${stemPhotoDays[0]}`)
    await dialog.trigger('keydown', { key: 'ArrowLeft' })
    expect(title()).toContain('Foto 1 von 2')
    await dialog.trigger('keydown', { key: 'ArrowRight' })
    expect(title()).toContain(`Foto 2 von 2 · ${stemPhotoDays[1]}`)
    await dialog.get('button[aria-label="Foto 1"]').trigger('click')
    expect(title()).toContain(`Foto 1 von 2 · ${stemPhotoDays[0]}`)
    expect(dialog.get('button[aria-label="Foto 1"]').attributes('aria-pressed')).toBe('true')

    await dialog.trigger('keydown', { key: '+' })
    expect(dialog.text()).toContain('150 %')
    await dialog.trigger('keydown', { key: 'ArrowRight' })
    expect(dialog.text()).toContain('100 %')
  })

  it('zooms by buttons, keys, wheel and double click; the percentage resets to the fit', async () => {
    const { wrapper } = await open('/insights/stems/104')
    await largePhoto(wrapper).trigger('click')
    const dialog = wrapper.get('dialog')
    const zoom = () => dialog.get('button[aria-label^="Zoom"]').text()
    const frame = dialog.get('div.touch-none')

    expect(zoom()).toBe('100 %')
    for (const percent of ['150 %', '200 %', '300 %', '400 %', '400 %']) {
      await dialog.get('button[aria-label="Vergrößern"]').trigger('click')
      expect(zoom()).toBe(percent)
    }
    for (const percent of ['300 %', '200 %']) {
      await dialog.trigger('keydown', { key: '-' })
      expect(zoom()).toBe(percent)
    }
    await dialog.get('button[aria-label^="Zoom"]').trigger('click')
    expect(zoom()).toBe('100 %')
    await dialog.get('button[aria-label="Verkleinern"]').trigger('click')
    expect(zoom()).toBe('100 %')

    await frame.trigger('wheel', { deltaY: -100 })
    expect(zoom()).toBe('115 %')
    await frame.trigger('wheel', { deltaY: 100 })
    expect(zoom()).toBe('100 %')

    await frame.trigger('dblclick')
    expect(zoom()).toBe('200 %')
    await frame.trigger('dblclick')
    expect(zoom()).toBe('100 %')
  })

  it('closes with the button', async () => {
    const { wrapper } = await open('/insights/stems/104')
    await largePhoto(wrapper).trigger('click')
    await wrapper.get('dialog button[aria-label="Schließen"]').trigger('click')
    expect(wrapper.find('dialog').exists()).toBe(false)
  })

  it('names the download of a beam with its tag', async () => {
    const { wrapper } = await open('/insights/beams/104-A')
    await largePhoto(wrapper).trigger('click')
    expect(wrapper.get('dialog a[download]').attributes('download')).toBe('00104-A-1.jpg')
    expect(squeezed(wrapper.get('dialog header p').text())).toBe(
      'Balken 00104-A · Foto 1 von 1 · 31.10., 11:46',
    )
  })
})
