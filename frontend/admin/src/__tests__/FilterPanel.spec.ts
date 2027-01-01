import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'

import { user } from '@/auth'
import { createAdminRouter } from '@/router'
import App from '../App.vue'
import { fakeApi } from './fakeApi'
import { chipTexts, popup, stubBrowser } from './popup'
import { mediaList } from './setup'

const CODE = 'K7QM-4XHT-9RDP'

/** A list on a phone: every media query matches, so the window is narrower than 640 px. */
async function open(path: string) {
  fakeApi({ [CODE]: 'admin' })
  const router = createAdminRouter(createMemoryHistory())
  await router.push('/insights/login')
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
  await flushPromises()
  await wrapper.get('input').setValue(CODE)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  await router.push(path)
  await flushPromises()
  return { router, wrapper }
}

const filterButton = () => document.querySelector<HTMLButtonElement>('[data-filter-panel]')!
const text = (element: Element) => element.textContent!.replace(/\s+/g, ' ').trim()
const inPopup = (label: string) =>
  [...popup()!.querySelectorAll('button')].find((button) => text(button) === label)!
const primary = () =>
  [...popup()!.querySelectorAll('button')].map(text).find((label) => label.endsWith('nzeigen'))
const section = (id: string) =>
  popup()!.querySelector<HTMLDetailsElement>(`[data-section="${id}"]`)!
const field = () => popup()!.querySelector<HTMLInputElement>('input[type=text]')!
async function click(element: HTMLElement) {
  element.click()
  await flushPromises()
}
async function enter(value: string) {
  field().value = value
  field().dispatchEvent(new Event('input'))
  field().dispatchEvent(new Event('change'))
  await flushPromises()
}

enableAutoUnmount(afterEach)
beforeEach(() => {
  // The period in the panel shows the year only outside the current one.
  vi.setSystemTime(new Date('2026-11-09T12:00:00Z'))
  user.value = null
  stubBrowser()
  vi.stubGlobal('matchMedia', () => mediaList(true))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('filter panel below 640 px', () => {
  it('has the button without any filter and names the hits', async () => {
    await open('/insights/stems')
    expect(text(filterButton())).toBe('Filter')

    await click(filterButton())
    expect(primary()).toMatch(/^\d+ Stämme anzeigen$/)
    expect(inPopup('Filter zurücksetzen').disabled).toBe(true)
    expect(popup()!.querySelectorAll('details[open]')).toHaveLength(0)
  })

  it('keeps the button with an empty result', async () => {
    await open('/insights/stems?tags=1998')
    expect(text(filterButton())).toBe('Filter 1')
    await click(filterButton())
    expect(primary()).toBe('0 Stämme anzeigen')
  })

  it('shows a filtered URL in the badge, the chips and the panel', async () => {
    await open('/insights/beams?tags=104')
    expect(chipTexts()).toEqual(['Kennung: 104'])
    await click(filterButton())
    expect(field().value).toBe('104')
  })

  it('makes one history entry per opening', async () => {
    const { router } = await open('/insights/stems')
    const push = vi.spyOn(router, 'push')
    const replace = vi.spyOn(router, 'replace')
    await click(filterButton())
    await enter('104')
    expect(push).toHaveBeenCalledTimes(1)
    await enter('7')
    expect(push).toHaveBeenCalledTimes(1)
    expect(replace).toHaveBeenCalled()
    expect(router.currentRoute.value.query.tags).toBe('7')

    router.back()
    await flushPromises()
    expect(router.currentRoute.value.query.tags).toBeUndefined()
  })

  it('opens the section of a chip, closes by the button and focuses the chip', async () => {
    await open('/insights/activity?from=2026-11-01')
    await click(document.querySelector<HTMLElement>('[data-chip="range"]')!)
    expect(section('range').open).toBe(true)
    expect(text(section('range').querySelector('summary')!)).toBe('Zeitraumab 01.11.')
    expect(primary()).toMatch(/^\d+ (Eintrag|Einträge) anzeigen$/)

    await click(inPopup(primary()!))
    expect(popup()).toBeNull()
    expect(document.activeElement).toBe(document.querySelector('[data-chip="range"]'))
  })

  it('focuses the field for the chip "Kennung", and "Filter" after the last chip is removed', async () => {
    await open('/insights/stems?tags=104')
    await click(document.querySelector<HTMLElement>('[data-chip="tags"]')!)
    expect(document.activeElement).toBe(field())
    await click(popup()!.querySelector<HTMLElement>('[aria-label="Schließen"]')!)

    await click(document.querySelector<HTMLElement>('[aria-label="Filter Kennung entfernen"]')!)
    expect(document.activeElement).toBe(filterButton())
  })
})
