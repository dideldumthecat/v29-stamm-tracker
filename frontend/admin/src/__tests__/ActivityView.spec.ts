import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'

import { formatTime } from '@/activity'
import { user } from '@/auth'
import { createAdminRouter } from '@/router'
import App from '../App.vue'
import { activityFixture } from './fakeActivity'
import { fakeApi } from './fakeApi'
import { chipTexts, filterButton, popup, pressEscape, stubBrowser } from './popup'

const CODE = 'K7QM-4XHT-9RDP'

async function open(path = '/insights/activity', options: Parameters<typeof fakeApi>[1] = {}) {
  const api = fakeApi({ [CODE]: 'admin' }, options)
  const router = createAdminRouter(createMemoryHistory())
  await router.push('/insights/login')
  // attached to the document, so that focus can be checked
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
  await flushPromises()
  await wrapper.get('input').setValue(CODE)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  await router.push(path)
  await flushPromises()
  return { api, router, wrapper }
}

type Wrapper = Awaited<ReturnType<typeof open>>['wrapper']

/** The element of the entry that arrived at this German time on 31 October (the times are unique there). */
const entryAt = (wrapper: Wrapper, time: string) =>
  wrapper
    .findAll('section')[1]
    .findAll('time')
    .find((t) => t.text() === time)!
    .element.closest('article')!
const tagsField = (wrapper: Wrapper) => wrapper.get<HTMLInputElement>('#activity-tags')
// setValue also sends "change", which applies at once: this is the Enter / leaving-the-field case
const setTags = async (wrapper: Wrapper, tags: string) => {
  await tagsField(wrapper).setValue(tags)
  await flushPromises()
}
// typing only: sends "input" like a keystroke, nothing else
const typeTags = (wrapper: Wrapper, text: string) => {
  tagsField(wrapper).element.value = text
  return tagsField(wrapper).trigger('input')
}
// "Filter zurücksetzen" is in the results bar, and only there while a filter is set; undefined otherwise
const resetLink = (wrapper: Wrapper) =>
  wrapper.findAll('button').find((b) => b.text() === 'Filter zurücksetzen')!
// The filters "Zeitraum" and "Person" live in pop-ups. setValue also sends "change", which applies at once.
const openPopup = async (id: string) => {
  // A person first leaves the open one: the click outside closes it before the click on the next button
  if (popup()) {
    pressEscape()
    await flushPromises()
  }
  filterButton(id).click()
  await flushPromises()
}
const setDate = async (label: 'Von' | 'Bis', day: string) => {
  const field = [...popup()!.querySelectorAll('label')]
    .find((candidate) => candidate.textContent!.trim().startsWith(label))!
    .querySelector('input')!
  field.value = day
  field.dispatchEvent(new Event('input'))
  field.dispatchEvent(new Event('change'))
  await flushPromises()
}
const pickPerson = async (name: string) => {
  const radio = [...popup()!.querySelectorAll('label')]
    .find((candidate) => candidate.textContent!.trim() === name)!
    .querySelector('input')!
  radio.click()
  await flushPromises()
}
const squeezed = (element: Element) => element.textContent!.replace(/\s+/g, ' ')

enableAutoUnmount(afterEach)
beforeEach(() => {
  user.value = null
  stubBrowser()
})
afterEach(() => vi.unstubAllGlobals())

describe('activity page', () => {
  it.each([
    ['Gruppe', 'a visitor', false],
    ['Person', 'an administrator', true],
  ])('calls the filter and its chip "%s" for %s', async (name, _, signedIn) => {
    const pick = activityFixture.users[0]
    if (signedIn) await open(`/insights/activity?user=${pick.id}`)
    else {
      fakeApi({}, { insightsPublic: true })
      const router = createAdminRouter(createMemoryHistory())
      await router.push(`/insights/activity?user=${pick.id}`)
      mount(App, { attachTo: document.body, global: { plugins: [router] } })
      await flushPromises()
    }

    expect(filterButton('user').textContent).toContain(name)
    expect(chipTexts()).toEqual([`${name}: ${pick.name}`])
  })

  it('shows the title, only the number of entries and the days with their dates', async () => {
    const { wrapper } = await open()

    expect(wrapper.get('h1').text()).toBe('Aktivität')
    expect(wrapper.get('header > p').text().replace(/\s+/g, ' ')).toBe(
      'Wer hat wann was erfasst? Die Uhrzeit links ist der Eingang am Server (nach einem Sync), die Zeiten in den Details sind die Uhrzeit am Handy zum Zeitpunkt der Erfassung.',
    )
    expect(wrapper.text()).not.toContain('neueste zuerst')
    // the number stands alone, without a legend behind it
    expect(wrapper.get('main > div.sticky p').text()).toBe('6 Einträge')
    expect(wrapper.text()).not.toContain('Personen')
    const days = wrapper.findAll('section')
    expect(days.map((day) => day.get('h2').text())).toEqual(['Di, 03.11.2026', 'Sa, 31.10.2026'])
    expect(days[1].get('h2').element.parentElement).toBe(days[1].element)
    expect(days[1].text()).not.toContain('31 Ereignisse')
  })

  it('reports the height of the bar and leaves no value behind when the page is left', async () => {
    // jsdom has no layout: every element is 60 px high
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60)
    const { wrapper, router } = await open()
    const style = document.documentElement.style
    expect(style.getPropertyValue('--sticky-bar-height')).toBe('60px')

    // the bar stays with "Waldesruh" as long as a filter is set
    await router.push('/insights/activity?tags=999')
    await flushPromises()
    expect(wrapper.text()).toContain('Waldesruh')
    expect(style.getPropertyValue('--sticky-bar-height')).toBe('60px')

    await router.push('/insights/activity')
    await flushPromises()
    expect(style.getPropertyValue('--sticky-bar-height')).toBe('60px')
    height.mockRestore()
    wrapper.unmount()
    expect(style.getPropertyValue('--sticky-bar-height')).toBe('')
  })

  it('writes an entry as time, person with counts behind it, and bullet points without tags', async () => {
    const { wrapper } = await open()
    const entry = entryAt(wrapper, '11:48')

    expect(entry.querySelector('p')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      'Aaron Bauer 11 Ereignisse',
    )
    expect([...entry.querySelectorAll('ul > li')].map((li) => li.textContent)).toEqual([
      '3 Balken angelegt',
      'Gesägt – 1 Stamm',
      'Notiz – 1 Balken',
      '3 Fotos',
    ])
    expect(squeezed(entryAt(wrapper, '17:09'))).toContain('2 Ereignisse')
    expect(wrapper.findAll('button').find((b) => b.text() === 'Details')).toBeUndefined()
  })

  it('shows numbers with comma and unit and months in words', async () => {
    const { wrapper } = await open()
    const details = wrapper.findAll('section')[0].get('details')

    const cells = details
      .findAll('dl > div')
      .map((row) => [row.get('dt').text(), row.get('dd').text()])
    expect(cells).toEqual([
      ['Länge', '4,10 m'],
      ['Stammmittendurchmesser groß', '32,5 cm'],
      ['Fälldatum', 'Oktober 2026'],
    ])
  })

  it('keeps the single stems and beams in a closed <details>, tags padded with grey zeros', async () => {
    const { wrapper } = await open()
    const details = entryAt(wrapper, '11:48').querySelector('details')!
    expect(details.open).toBe(false)
    // both texts are in the DOM, CSS shows the one that fits the state (the e2e test checks which)
    expect(details.querySelector('summary')!.textContent).toBe('Details anzeigenDetails ausblenden')
    expect(details.querySelector('summary')!.className).toContain('list-none')
    expect(details.querySelector('summary svg')!.getAttribute('aria-hidden')).toBe('true')

    details.open = true
    // one list of rows per stem or beam; tag (left) and time (right) form the header of its card, which names the list
    const items = [...details.querySelectorAll('dl')]
    const tagOf = (table: Element) => table.previousElementSibling!.querySelector('span')!
    expect(items.map((table) => tagOf(table).textContent)).toEqual([
      '00104-C',
      '00104-B',
      '00104-A',
      '00104',
    ])
    const tag = tagOf(items[3]).querySelector('span span span')!
    expect(tag.textContent).toBe('00')
    expect(tag.className).toContain('opacity-40')
    expect(tagOf(items[3]).className).toContain('font-semibold')

    const last = items[0]
    // name and value apart; the tag of a new beam is part of its creation and not a row of its own
    expect(
      [...last.querySelectorAll('dl > div')].map((row) => [
        row.querySelector('dt')!.textContent!.trim(),
        row.querySelector('dd')!.textContent,
      ]),
    ).toEqual([
      ['Balken', 'angelegt'],
      ['Notiz', '105x145'],
      ['Fotos', '1 hinzugefügt'],
    ])
    // exactly one time per stem or beam: the device time of its first change, in German time
    const firstChanges = entryAt(wrapper, '11:48').querySelectorAll('dl')
    expect(
      [...firstChanges].map((table) => table.parentElement!.querySelectorAll('time').length),
    ).toEqual([1, 1, 1, 1])
    // newest first
    const entry = activityFixture.entries.find((e) => e.items.length === 4)!
    const newestFirst = [...entry.items].reverse()
    expect(
      [...firstChanges].map((table) =>
        table.parentElement!.querySelector('time')!.getAttribute('datetime'),
      ),
    ).toEqual(newestFirst.map((i) => i.changes[0].recorded_at))
    expect(
      [...firstChanges].map((table) => table.parentElement!.querySelector('time')!.textContent),
    ).toEqual(newestFirst.map((i) => formatTime(i.changes[0].recorded_at)))
    // the card has the radius of the other cards
    expect(details.querySelector('dl')!.parentElement!.className).toContain('card')
    const header = details.querySelector('dl')!.previousElementSibling!
    expect(header.className).toContain('border-soft')
    expect(details.querySelector('dl')!.getAttribute('aria-labelledby')).toBe(header.id)
    // the rows are not separated by lines
    expect(details.querySelector('dl > div')!.className).not.toContain('border')
    expect(details.querySelector('summary')!.className).toContain('text-base')
    // values are not bold
    expect(last.querySelectorAll('dd.font-semibold, dd.font-bold')).toHaveLength(0)
  })

  it('puts the filters in the URL and asks the server with them', async () => {
    const { api, router, wrapper } = await open()

    // One change at a time, like a person: each one is a navigation that finishes before the next
    await openPopup('range')
    await setDate('Von', '2026-10-31')
    await setDate('Bis', '2026-11-03')
    await openPopup('user')
    await pickPerson(activityFixture.users[2].name)
    await tagsField(wrapper).setValue(' 128 ')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({
      from: '2026-10-31',
      to: '2026-11-03',
      user: activityFixture.users[2].id,
      tags: '128',
    })
    const last = api.calls[api.calls.length - 1]
    expect(last).toContain('from=2026-10-31')
    expect(last).toContain('tags=128')
    expect(wrapper.text()).toContain('1 von 6 Einträgen')
  })

  it('shows the total next to the count only with a filter, and keeps it when the filter changes', async () => {
    const { wrapper } = await open()
    const text = () => wrapper.get('main > div.sticky p').text()
    expect(text()).toBe('6 Einträge')

    await setTags(wrapper, '1998')
    expect(text()).toBe('1 von 6 Einträgen')

    await setTags(wrapper, '104')
    expect(text()).toBe('1 von 6 Einträgen')

    await resetLink(wrapper).trigger('click')
    await flushPromises()
    expect(text()).toBe('6 Einträge')
  })

  it('reads the filter from the URL, also after a reload', async () => {
    const { api, wrapper } = await open('/insights/activity?tags=1998')

    expect(api.calls[api.calls.length - 1]).toContain('tags=1998')
    expect(
      (
        wrapper.findAll('input').find((i) => i.attributes('type') === 'text')!
          .element as HTMLInputElement
      ).value,
    ).toBe('1998')
    expect(wrapper.text()).toContain('1 von 6 Einträgen')
  })

  it('ignores filters an old link still carries and drops them with the next change', async () => {
    const { api, router, wrapper } = await open('/insights/activity?source=console&tags=1998')

    expect(api.calls[api.calls.length - 1]).not.toContain('source')
    expect(wrapper.text()).toContain('1 von 6 Einträgen')

    await openPopup('range')
    await setDate('Von', '2026-10-31')
    expect(router.currentRoute.value.query).toEqual({ tags: '1998', from: '2026-10-31' })
  })

  it('goes back to the previous filter with the back button', async () => {
    const { router, wrapper } = await open()
    await setTags(wrapper, '1998')
    expect(wrapper.text()).toContain('1 von 6 Einträgen')

    router.back()
    await flushPromises()
    expect(wrapper.text()).toContain('6 Einträge')
  })

  describe('"Ältere laden" and whole days', () => {
    // Fixture, newest first: 03.11. has 1 entry, 31.10. has 5 (user 4 wrote two of them, the last ones).
    const button = (wrapper: Wrapper) =>
      wrapper.findAll('button').find((b) => b.text() === 'Ältere laden')
    const shownEntries = (wrapper: Wrapper) => wrapper.findAll('section article > div > time')
    const headings = (wrapper: Wrapper) => wrapper.findAll('section h2').map((h) => h.text())
    const pages = (api: Awaited<ReturnType<typeof open>>['api']) =>
      api.calls.filter((call) => call.startsWith('GET /api/insights/activity')).length

    it('holds back a day that continues on the next page and shows it complete after one click', async () => {
      // page 1 = 03.11. and the first 3 of 31.10.: the older day may be unfinished
      const { api, wrapper } = await open('/insights/activity', { pageSize: 4 })
      expect(headings(wrapper)).toEqual(['Di, 03.11.2026'])
      expect(shownEntries(wrapper)).toHaveLength(1)
      // the count is the total of the filter, not of what is shown
      expect(wrapper.get('main > div.sticky p').text()).toBe('6 Einträge')
      expect(pages(api)).toBe(1)

      await button(wrapper)!.trigger('click')
      await flushPromises()

      expect(headings(wrapper)).toEqual(['Di, 03.11.2026', 'Sa, 31.10.2026'])
      expect(shownEntries(wrapper)).toHaveLength(6)
      expect(button(wrapper)).toBeUndefined()
      expect(pages(api)).toBe(2)
    })

    it('does not change the days already shown when older ones arrive', async () => {
      // pages of 1 entry: 03.11. is complete as soon as the first 31.10. entry shows up on page 2
      const { wrapper } = await open('/insights/activity', { pageSize: 1 })
      const first = wrapper.findAll('section')[0].element
      expect(headings(wrapper)).toEqual(['Di, 03.11.2026'])

      await button(wrapper)!.trigger('click')
      await flushPromises()

      expect(wrapper.findAll('section')[0].element).toBe(first)
      expect(wrapper.findAll('section')[0].findAll('article')).toHaveLength(1)
      expect(headings(wrapper)).toEqual(['Di, 03.11.2026', 'Sa, 31.10.2026'])
      expect(shownEntries(wrapper)).toHaveLength(6)
    })

    it('keeps the text of the bar with a filter when older entries are loaded', async () => {
      const { wrapper } = await open('/insights/activity?tags=1-200', { pageSize: 1 })
      const text = () => wrapper.get('main > div.sticky p').text()
      const before = text()
      expect(before).toMatch(/^\d+ von 6 Einträgen$/)

      await button(wrapper)!.trigger('click')
      await flushPromises()

      expect(text()).toBe(before)
    })

    it('loads a day larger than a page without another click', async () => {
      // 31.10. has 5 entries, pages hold 2: one click fetches pages until the day is complete
      const { api, wrapper } = await open('/insights/activity', { pageSize: 2 })
      expect(headings(wrapper)).toEqual(['Di, 03.11.2026'])
      expect(pages(api)).toBe(1)

      await button(wrapper)!.trigger('click')
      await flushPromises()

      expect(pages(api)).toBe(3) // page 1 and the 2 pages that complete 31.10.
      expect(shownEntries(wrapper)).toHaveLength(6)
      expect(button(wrapper)).toBeUndefined()
    })

    it('keeps loading on the first load until one whole day can be shown', async () => {
      // user 4 has two entries on 31.10. only: page 1 cannot tell whether the day is finished
      const { api, wrapper } = await open(
        '/insights/activity?user=00000000-0000-7000-8000-000000000004',
        {
          pageSize: 1,
        },
      )
      expect(api.calls.filter((call) => call.includes('user=')).length).toBe(2)
      expect(headings(wrapper)).toEqual(['Sa, 31.10.2026'])
      expect(shownEntries(wrapper)).toHaveLength(2)
      expect(button(wrapper)).toBeUndefined()
    })

    it('shows the oldest day once everything is loaded, and no button', async () => {
      const { wrapper } = await open('/insights/activity', { pageSize: 50 })
      expect(headings(wrapper)).toEqual(['Di, 03.11.2026', 'Sa, 31.10.2026'])
      expect(shownEntries(wrapper)).toHaveLength(6)
      expect(button(wrapper)).toBeUndefined()
    })

    it('keeps what is shown, reports "Laden fehlgeschlagen." and carries on with the next click', async () => {
      const { api, wrapper } = await open('/insights/activity', { pageSize: 2 })
      expect(headings(wrapper)).toEqual(['Di, 03.11.2026'])

      api.failActivity()
      await button(wrapper)!.trigger('click')
      await flushPromises()

      expect(wrapper.get('[role=alert]').text()).toBe('Laden fehlgeschlagen.')
      expect(headings(wrapper)).toEqual(['Di, 03.11.2026'])
      expect(shownEntries(wrapper)).toHaveLength(1)
      expect(button(wrapper)!.attributes('disabled')).toBeUndefined()

      api.failActivity(false)
      await button(wrapper)!.trigger('click')
      await flushPromises()

      expect(wrapper.find('[role=alert]').exists()).toBe(false)
      expect(headings(wrapper)).toEqual(['Di, 03.11.2026', 'Sa, 31.10.2026'])
      expect(shownEntries(wrapper)).toHaveLength(6)
    })

    it('does not mix in pages of a filter that has been left', async () => {
      const { wrapper } = await open('/insights/activity', { pageSize: 2 })
      // hold the page of the old filter back, then change the filter
      let release!: (value: Response) => void
      const held = new Promise<Response>((resolve) => (release = resolve))
      vi.mocked(fetch).mockImplementationOnce(() => held)
      await button(wrapper)!.trigger('click')
      await setTags(wrapper, '1998')
      expect(wrapper.get('main > div.sticky p').text()).toBe('1 von 6 Einträgen')

      release(new Response(JSON.stringify(activityFixture)))
      await flushPromises()

      expect(wrapper.get('main > div.sticky p').text()).toBe('1 von 6 Einträgen')
      expect(shownEntries(wrapper)).toHaveLength(1)
    })

    it('puts the button and the failure message in the middle', async () => {
      const { api, wrapper } = await open('/insights/activity', { pageSize: 2 })
      api.failActivity()
      await button(wrapper)!.trigger('click')
      await flushPromises()

      const box = button(wrapper)!.element.parentElement!
      expect(box.className).toContain('flex-col')
      expect(box.className).toContain('items-center')
      // the message stands above the button
      expect(box.firstElementChild).toBe(wrapper.get('[role=alert]').element)
    })
  })

  describe('without entries', () => {
    it('shows "Waldesruh" and, with a filter, the button of the bar that clears it, and only that one', async () => {
      const { api, router, wrapper } = await open('/insights/activity?tags=999&from=2026-10-31')
      expect(wrapper.get('h2').text()).toBe('Waldesruh')
      expect(wrapper.text()).toContain('Keine Ergebnisse weit und breit gefunden.')
      expect(wrapper.find('svg[aria-hidden=true]').exists()).toBe(true)
      expect(wrapper.text()).not.toContain('Ältere laden')
      expect(
        wrapper.findAll('button').filter((b) => b.text() === 'Filter zurücksetzen'),
      ).toHaveLength(1)
      expect(wrapper.get('[role=status]').find('button').exists()).toBe(false)

      await resetLink(wrapper).trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({})
      expect(api.calls[api.calls.length - 1]).not.toContain('tags=')
      expect(wrapper.text()).toContain('6 Einträge')
      expect(wrapper.text()).not.toContain('Waldesruh')
    })

    it('offers no button without a filter', async () => {
      // a page size of 0 makes the fake answer "no entries" without any filter
      const { wrapper } = await open('/insights/activity', { pageSize: 0 })
      expect(wrapper.text()).toContain('Waldesruh')
      expect(resetLink(wrapper)).toBeUndefined()
    })
  })

  it('reports an error and tries again', async () => {
    const { api, wrapper } = await open('/insights/activity?from=2026-10-31')
    api.failActivity()
    await setTags(wrapper, '1998')
    expect(wrapper.get('[role=alert]').text()).toContain('Hier ist grad der Wurm drin')

    api.failActivity(false)
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Erneut versuchen')!
      .trigger('click')
    await flushPromises()
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    expect(wrapper.text()).toContain('1 von 6 Einträgen')
  })

  it('keeps the last known count for an answer 400 and shows 0 of it', async () => {
    const { router, wrapper } = await open()
    await router.push('/insights/activity?tags=bad')
    await flushPromises()
    expect(wrapper.get('main > div.sticky p').text()).toBe('0 von 6 Einträgen')
    expect(chipTexts()).toEqual(['Kennung: bad'])
  })

  it('shows "Waldesruh" for a filter the server cannot read, with the button that clears it', async () => {
    // the activity first, then the unreadable filter on the same page
    const { api, router, wrapper } = await open()
    await router.push('/insights/activity?tags=bad')
    await flushPromises()

    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    expect(wrapper.get('h2').text()).toBe('Waldesruh')
    expect(wrapper.text()).toContain('Keine Ergebnisse weit und breit gefunden.')
    expect(wrapper.text()).not.toContain('Ältere laden')
    // the chip of an unreadable Kennung is there; the answer 400 has no count, the one of the page before counts
    expect(chipTexts()).toEqual(['Kennung: bad'])
    expect(wrapper.get('main > div.sticky p').text()).toBe('0 von 6 Einträgen')

    await resetLink(wrapper).trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({})
    expect(api.calls[api.calls.length - 1]).not.toContain('tags=')
    expect(wrapper.text()).toContain('6 Einträge')
  })

  describe('the button "Filter zurücksetzen" in the results bar', () => {
    it('is only there while a filter is set in the URL, in the bar and not in the filter bar', async () => {
      const { wrapper } = await open()
      expect(resetLink(wrapper)).toBeUndefined()

      for (const filter of ['from=2026-10-31', 'to=2026-11-03', 'tags=128']) {
        const { wrapper: filtered } = await open(`/insights/activity?${filter}`)
        expect(resetLink(filtered).attributes('type')).toBe('button')
        expect(resetLink(filtered).attributes('disabled')).toBeUndefined()
        expect(filtered.get('form').text()).not.toContain('Filter zurücksetzen')
        expect(resetLink(filtered).element.closest('main > div.sticky')).not.toBeNull()
      }
    })

    it('clears all filters, loads again, empties the Kennung field and focuses it', async () => {
      const { api, router, wrapper } = await open('/insights/activity?from=2026-10-31&tags=128')
      expect(tagsField(wrapper).element.value).toBe('128')

      await resetLink(wrapper).trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({})
      expect(api.calls[api.calls.length - 1]).not.toMatch(/from=|tags=/)
      expect(wrapper.text()).toContain('6 Einträge')
      expect(tagsField(wrapper).element.value).toBe('')
      expect(document.activeElement).toBe(tagsField(wrapper).element)
    })

    it('drops a running search of the Kennung field', async () => {
      vi.useFakeTimers()
      try {
        const { router, wrapper } = await open('/insights/activity?from=2026-10-31')
        await typeTags(wrapper, '128')
        await resetLink(wrapper).trigger('click')
        await vi.advanceTimersByTimeAsync(1000)
        expect(router.currentRoute.value.query).toEqual({})
        expect(tagsField(wrapper).element.value).toBe('')
      } finally {
        vi.useRealTimers()
      }
    })
  })

  it('turns exactly the filters that are set white with a black border', async () => {
    const { wrapper } = await open()
    const set = (id: string) => filterButton(id).className.includes('border-ink')
    expect(tagsField(wrapper).classes()).toEqual(
      expect.arrayContaining(['border-dim', 'bg-transparent']),
    )
    expect(['range', 'user'].map(set)).toEqual([false, false])

    await setTags(wrapper, '128')
    expect(tagsField(wrapper).classes()).toEqual(expect.arrayContaining(['border-ink', 'bg-paper']))
    expect(tagsField(wrapper).classes()).not.toContain('bg-transparent')
    expect(['range', 'user'].map(set)).toEqual([false, false])

    await openPopup('range')
    await setDate('Bis', '2026-11-03')
    expect(set('range')).toBe(true)
    expect(filterButton('range').className).toContain('font-bold')
    expect(set('user')).toBe(false)
  })

  describe('the chips of the active filters', () => {
    const person = activityFixture.users[1]
    const all = `/insights/activity?tags=1998&from=2026-11-01&to=2026-11-03&user=${person.id}`
    const chip = (id: string) => document.querySelector<HTMLElement>(`[data-chip="${id}"]`)!
    const remove = (name: string) =>
      document.querySelector<HTMLElement>(`button[aria-label="Filter ${name} entfernen"]`)!
    beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-09T12:00:00Z') }))
    afterEach(() => vi.useRealTimers())

    it('shows no chip without a filter', async () => {
      await open()
      expect(chipTexts()).toEqual([])
      expect(document.querySelector('ul[aria-label="Aktive Filter"]')).toBeNull()
    })

    it('shows one chip per filter behind the count, in the order of the filter bar', async () => {
      await open(all)
      expect(chipTexts()).toEqual([
        'Kennung: 1998',
        'Zeitraum: 01.11.–03.11.',
        `Person: ${person.name}`,
      ])
    })

    it.each([
      ['from=2026-11-01', 'Zeitraum: ab 01.11.'],
      ['to=2026-11-03', 'Zeitraum: bis 03.11.'],
    ])('writes a period with one end as "ab" or "bis" (%s)', async (filter, text) => {
      await open(`/insights/activity?${filter}`)
      expect(chipTexts()).toEqual([text])
    })

    it('has a cross per chip that removes only this filter; the period goes as a whole', async () => {
      const { router } = await open(all)
      remove('Person').click()
      await flushPromises()
      expect(router.currentRoute.value.query).toEqual({
        tags: '1998',
        from: '2026-11-01',
        to: '2026-11-03',
      })
      expect(chipTexts()).toEqual(['Kennung: 1998', 'Zeitraum: 01.11.–03.11.'])

      remove('Zeitraum').click()
      await flushPromises()
      expect(router.currentRoute.value.query).toEqual({ tags: '1998' })

      remove('Kennung').click()
      await flushPromises()
      expect(router.currentRoute.value.query).toEqual({})
      expect(chipTexts()).toEqual([])
    })

    it('puts the focus on the next chip after a removal, without one on the button of the filter', async () => {
      await open(all)
      remove('Kennung').click()
      await flushPromises()
      expect(document.activeElement).toBe(chip('range'))

      remove('Person').click()
      await flushPromises()
      expect(document.activeElement).toBe(filterButton('user'))
    })

    it('opens the pop-up of its filter on a click and scrolls to the button; the chip of the Kennung focuses the field', async () => {
      const { wrapper } = await open(all)
      chip('range').click()
      await flushPromises()
      expect(popup()?.getAttribute('aria-label')).toBe('Zeitraum')
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
      // Escape brings the focus back to the button
      pressEscape()
      await flushPromises()
      expect(popup()).toBeNull()
      expect(document.activeElement).toBe(filterButton('range'))

      chip('tags').click()
      expect(document.activeElement).toBe(tagsField(wrapper).element)
    })

    it('stays above "Waldesruh" with the count 0 and the chips, and removing the chip brings the list back', async () => {
      const { wrapper, router } = await open('/insights/activity?tags=999')
      expect(wrapper.get('h2').text()).toBe('Waldesruh')
      const bar = wrapper.get('main > div.sticky')
      expect(bar.get('p').text()).toBe('0 von 6 Einträgen')
      expect(chipTexts()).toEqual(['Kennung: 999'])
      // the bar comes before the card
      expect(
        bar.element.compareDocumentPosition(wrapper.get('[role=status]').element) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      expect(wrapper.find('section').exists()).toBe(false)

      document.querySelector<HTMLElement>('button[aria-label="Filter Kennung entfernen"]')!.click()
      await flushPromises()
      expect(router.currentRoute.value.query).toEqual({})
      expect(wrapper.get('main > div.sticky p').text()).toBe('6 Einträge')
      expect(wrapper.findAll('section').length).toBeGreaterThan(0)
    })

    it('has no bar while loading, and none without a filter and without entries', async () => {
      const { wrapper } = await open()
      let release!: (value: Response) => void
      const held = new Promise<Response>((resolve) => (release = resolve))
      vi.mocked(fetch).mockImplementationOnce(() => held)
      await setTags(wrapper, '128')
      expect(wrapper.find('main > div.sticky').exists()).toBe(false)
      release(new Response(JSON.stringify(activityFixture)))
      await flushPromises()
      expect(wrapper.find('main > div.sticky').exists()).toBe(true)

      // the server has nothing at all
      const { router, wrapper: empty } = await open()
      vi.mocked(fetch).mockImplementationOnce(async () =>
        Response.json({
          ...activityFixture,
          entries: [],
          next_cursor: null,
          entries_unfiltered: 0,
          totals: { entries: 0, events: 0, photos: 0, users: 0 },
        }),
      )
      await router.push('/insights/activity?x=1')
      await flushPromises()
      expect(empty.get('h2').text()).toBe('Waldesruh')
      expect(empty.find('main > div.sticky').exists()).toBe(false)
    })
  })

  it('offers the period and the people in pop-ups; people are ticks without "Alle" and "Nicht erfasst", with a badge', async () => {
    const people = activityFixture.users
    const { router, wrapper } = await open()
    expect(wrapper.findAll('form label').map((label) => label.text())).toEqual(['Kennung'])
    expect(filterButton('range').textContent).toContain('Zeitraum')
    expect(filterButton('user').textContent).toContain('Person')
    // no badge without a pick
    expect(filterButton('user').querySelector('span')).toBeNull()

    await openPopup('user')
    const labels = [...popup()!.querySelectorAll('label')].map((label) => label.textContent!.trim())
    expect(labels).toEqual(people.map((candidate) => candidate.name))
    expect(popup()!.querySelectorAll('input[type=checkbox]')).toHaveLength(people.length)

    await pickPerson(people[2].name)
    await pickPerson(people[0].name)
    expect(router.currentRoute.value.query.user).toBe(`${people[2].id},${people[0].id}`)
    expect(filterButton('user').querySelector('span')!.textContent).toBe('2')
    expect(chipTexts()).toEqual([`Person: ${people[0].name}, ${people[2].name}`])
    // the entries of both
    expect(
      wrapper
        .findAll('article p span.font-semibold')
        .map((name) => name.text())
        .sort(),
    ).toEqual([people[0].name, people[2].name, people[2].name].sort())

    await pickPerson(people[1].name)
    expect(chipTexts()).toEqual(['Person: 3 ausgewählt'])
    // unticking the last ones leaves no filter
    for (const person of people.slice(0, 3)) await pickPerson(person.name)
    expect(router.currentRoute.value.query).toEqual({})
  })

  it('reads an old link with a single person and a link with two', async () => {
    const people = activityFixture.users
    await open(`/insights/activity?user=${people[2].id}`)
    expect(chipTexts()).toEqual([`Person: ${people[2].name}`])
    await openPopup('user')
    expect(popup()!.querySelectorAll('input:checked')).toHaveLength(1)

    const { api: second } = await open(`/insights/activity?user=${people[0].id},${people[3].id}`)
    expect(second.calls[second.calls.length - 1]).toContain(
      `user=${encodeURIComponent(`${people[0].id},${people[3].id}`)}`,
    )
  })

  it('takes a beam tag in the Kennung and shows it as typed', async () => {
    const { wrapper } = await open()
    await setTags(wrapper, '104-a')
    expect(chipTexts()).toEqual(['Kennung: 104-a'])
    expect(wrapper.text()).toContain('1 von 6 Einträgen')
    // only the beam, not the stem
    expect(wrapper.text()).toContain('104-A')
    expect(wrapper.findAll('article a').map((link) => link.text())).toEqual(['00104-A'])
    expect(tagsField(wrapper).attributes('placeholder')).toBe('z. B. 104, 100-120 oder 104-A')
  })

  it('shows a rotating saw blade on a white card while loading, the filters stay', async () => {
    const { wrapper } = await open()
    // hold the answer back
    let release!: (value: Response) => void
    const held = new Promise<Response>((resolve) => (release = resolve))
    vi.mocked(fetch).mockImplementationOnce(() => held)

    await setTags(wrapper, '128')
    const card = wrapper.get('[role=status]')
    expect(card.get('h2').text()).toBe('Einen Moment …')
    expect(card.get('p').text()).toBe('Inhalt wird zurechtgesägt')
    expect(card.classes()).toContain('min-h-72')
    expect(card.classes()).not.toContain('card')
    expect(card.get('h2').classes()).toEqual(expect.arrayContaining(['text-display', 'font-bold']))
    expect(card.get('p').classes()).toEqual(expect.arrayContaining(['text-mute', 'max-w-[32ch]']))
    expect(card.get('svg').attributes('aria-hidden')).toBe('true')
    expect(card.get('g').classes()).toContain('spinning')
    expect(wrapper.find('section').exists()).toBe(false)
    expect(wrapper.find('form').exists()).toBe(true)

    release(new Response(JSON.stringify(activityFixture)))
    await flushPromises()
    expect(wrapper.find('[role=status]').exists()).toBe(false)
  })

  it('reports no connection as an error, not as "Waldesruh"', async () => {
    const { wrapper } = await open()
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await setTags(wrapper, '128')
    expect(wrapper.get('[role=alert]').text()).toContain('Auf dem Holzweg')
    expect(wrapper.text()).not.toContain('Waldesruh')
  })

  describe('searching for a tag while typing', () => {
    afterEach(() => vi.useRealTimers())
    const clearButton = (wrapper: Wrapper) => wrapper.find('button[aria-label="Kennung leeren"]')
    const wait = async (ms: number) => {
      vi.advanceTimersByTime(ms)
      await flushPromises()
    }
    // only the timers of the field are faked: flushPromises needs the real setImmediate
    const fake = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

    it('applies a complete entry 500 ms after the last keystroke, without Enter', async () => {
      const { api, router, wrapper } = await open()
      fake()

      await typeTags(wrapper, '104')
      await wait(499)
      expect(router.currentRoute.value.query).toEqual({})
      await wait(1)

      expect(router.currentRoute.value.query).toEqual({ tags: '104' })
      expect(api.calls[api.calls.length - 1]).toContain('tags=104')
    })

    it('sends only what is complete, and only the last one of several keystrokes', async () => {
      const { api, router, wrapper } = await open()
      fake()
      const before = api.calls.length

      await typeTags(wrapper, '100-')
      await wait(500)
      await typeTags(wrapper, '100-13')
      await wait(500)
      expect(api.calls).toHaveLength(before)
      await typeTags(wrapper, '100-130')
      await wait(300)
      await typeTags(wrapper, ' 100-130 ')
      await wait(500)

      expect(api.calls.slice(before)).toHaveLength(1)
      expect(router.currentRoute.value.query).toEqual({ tags: '100-130' })
      expect(wrapper.text()).not.toContain('Waldesruh')
      // the field keeps what was typed, blanks included
      expect(tagsField(wrapper).element.value).toBe(' 100-130 ')
    })

    it('applies an unreadable entry on Enter and on leaving the field, as "Waldesruh", and cancels the pause', async () => {
      const { api, router, wrapper } = await open()
      fake()
      const before = api.calls.length

      await typeTags(wrapper, '100-')
      await wait(500)
      await tagsField(wrapper).trigger('keydown.enter')
      await flushPromises()
      expect(router.currentRoute.value.query).toEqual({ tags: '100-' })
      expect(wrapper.get('h2').text()).toBe('Waldesruh')
      expect(wrapper.text()).toContain('Keine Ergebnisse weit und breit gefunden.')

      // a complete entry waiting for its pause is applied by "change" at once, and the pause then does nothing more
      await typeTags(wrapper, '104')
      await tagsField(wrapper).trigger('change')
      await flushPromises()
      expect(router.currentRoute.value.query).toEqual({ tags: '104' })
      const calls = api.calls.length
      await wait(1000)
      expect(api.calls).toHaveLength(calls)
      expect(calls).toBeGreaterThan(before)
    })

    it('removes the filter at once when the field is emptied', async () => {
      const { router, wrapper } = await open('/insights/activity?tags=104')
      fake()

      await typeTags(wrapper, '')
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({})
      expect(wrapper.text()).toContain('6 Einträge')
    })

    it('writes at most one history entry for a search with several pauses', async () => {
      const { router, wrapper } = await open()
      fake()
      const push = vi.spyOn(router, 'push')
      const replace = vi.spyOn(router, 'replace')

      for (const text of ['1', '10', '104', '1045', '104']) {
        await typeTags(wrapper, text)
        await wait(500)
      }

      expect(push).toHaveBeenCalledTimes(1)
      expect(replace).toHaveBeenCalledTimes(4)
      expect(router.currentRoute.value.query).toEqual({ tags: '104' })
      router.back()
      await flushPromises()
      expect(router.currentRoute.value.query).toEqual({})
    })

    it('does not touch the field while loading, and follows the URL when it changes from outside', async () => {
      const { router, wrapper } = await open()
      fake()
      const field = tagsField(wrapper).element

      await typeTags(wrapper, '104')
      await wait(500)
      expect(tagsField(wrapper).element).toBe(field)
      // typing on while the answer is outstanding keeps the text
      await typeTags(wrapper, '1045')
      expect(field.value).toBe('1045')

      await router.push({ query: { tags: '7' } })
      await flushPromises()
      expect(field.value).toBe('7')
      router.back()
      await flushPromises()
      expect(field.value).toBe('104')
    })

    it('shows the clear button only with text, and it empties field and filter and focuses the field', async () => {
      const { router, wrapper } = await open('/insights/activity?tags=104')
      expect(clearButton(wrapper).exists()).toBe(true)
      const button = clearButton(wrapper)
      expect(button.attributes('type')).toBe('button')
      expect(button.get('svg').attributes('aria-hidden')).toBe('true')
      expect(button.classes()).toEqual(expect.arrayContaining(['size-11', 'text-ink']))

      await typeTags(wrapper, '')
      expect(clearButton(wrapper).exists()).toBe(false)
      await typeTags(wrapper, '100-')
      await clearButton(wrapper).trigger('click')
      await flushPromises()

      expect(tagsField(wrapper).element.value).toBe('')
      expect(router.currentRoute.value.query).toEqual({})
      expect(clearButton(wrapper).exists()).toBe(false)
      expect(document.activeElement).toBe(tagsField(wrapper).element)
    })

    it('cancels a waiting pause when the clear button is used', async () => {
      const { api, router, wrapper } = await open()
      fake()

      await typeTags(wrapper, '104')
      await clearButton(wrapper).trigger('click')
      await flushPromises()
      const calls = api.calls.length
      await wait(1000)

      expect(api.calls).toHaveLength(calls)
      expect(router.currentRoute.value.query).toEqual({})
    })
  })

  it('marks "Aktivität" in the navigation', async () => {
    const { wrapper } = await open()
    expect(wrapper.get('nav [aria-current=page]').text()).toBe('Aktivität')
  })
})
