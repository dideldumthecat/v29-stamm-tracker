import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'

import { request } from '@/api/client'
import { insightsPublic, user } from '@/auth'
import { createAdminRouter } from '@/router'
import App from '../App.vue'
import { fakeApi } from './fakeApi'
import { openGearMenu, pressEscape, signOutFromMenu, stubBrowser } from './popup'
import { wideScreen } from './setup'

const ADMIN = 'K7QM-4XHT-9RDP'
const USER = 'W3ZV-8NBC-2F6G'
const CODES = { [ADMIN]: 'admin', [USER]: 'user' }

async function start(path: string) {
  const router = createAdminRouter(createMemoryHistory())
  await router.push(path)
  const wrapper = mount(App, { global: { plugins: [router] } })
  await flushPromises()
  return { router, wrapper }
}

async function signIn(wrapper: Awaited<ReturnType<typeof start>>['wrapper'], code: string) {
  await wrapper.get('input').setValue(code)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

enableAutoUnmount(afterEach)
beforeEach(() => {
  stubBrowser()
  user.value = undefined
  insightsPublic.value = false
})
afterEach(() => vi.unstubAllGlobals())

describe('router guard', () => {
  it('sends a visitor without sign-in to the login and back after signing in', async () => {
    const api = fakeApi(CODES)
    const { router, wrapper } = await start('/admin/users?y=1')

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/admin/users?y=1')

    await signIn(wrapper, ADMIN)

    expect(router.currentRoute.value.fullPath).toBe('/admin/users?y=1')
    expect(wrapper.get('h1').text()).toBe('Nutzer')
    expect(api.calls.slice(0, 3)).toEqual([
      'GET /api/session',
      'POST /api/session',
      'GET /api/admin/me',
    ])
  })

  it('asks the server only once per page load', async () => {
    const api = fakeApi(CODES)
    const { router, wrapper } = await start('/insights/login')
    await signIn(wrapper, ADMIN)
    const checks = () => api.calls.filter((call) => call === 'GET /api/session').length
    const afterSignIn = checks()
    await router.push('/admin/users')
    await router.push('/insights/activity')

    expect(checks()).toBe(afterSignIn)
  })

  it.each([
    '',
    '?redirect=//evil.example',
    '?redirect=//evil.example/insights/',
    '?redirect=https://evil.example/admin/users',
    '?redirect=/',
    '?redirect=/sync',
    '?redirect=/insights/..',
  ])('opens the dashboard after signing in on the login%s', async (query) => {
    fakeApi(CODES)
    const { router, wrapper } = await start(`/insights/login${query}`)
    await signIn(wrapper, ADMIN)

    expect(router.currentRoute.value.fullPath).toBe('/insights/')
  })

  it('opens the dashboard for "/insights/" and shows the 404 page for an unknown path', async () => {
    fakeApi(CODES)
    const { router, wrapper } = await start('/insights/login')
    await signIn(wrapper, ADMIN)
    await router.push('/insights/')
    expect(router.currentRoute.value.name).toBe('dashboard')
    expect(wrapper.get('h1').text()).toBe('Dashboard')

    await router.push('/insights/gibt-es-nicht')
    expect(wrapper.get('h1').text()).toBe('Seite nicht gefunden')
    expect(wrapper.find('header nav').exists()).toBe(true)
  })

  it('shows a retry instead of the login when the server cannot be reached, and opens the page with its URL after it', async () => {
    const api = fakeApi(CODES)
    await fetch('/api/session', { method: 'POST', body: JSON.stringify({ token: ADMIN }) })
    api.setOffline(true)
    const { router, wrapper } = await start('/insights/x')
    // mounting runs the guard for the start of the memory history ("/"); the real browser starts at the page itself
    await router.push('/insights/activity?tags=104')
    await flushPromises()

    expect(router.currentRoute.value.name).not.toBe('login')
    expect(wrapper.get('[role=alert]').text()).toContain('keine Verbindung zum Server')
    expect(wrapper.find('input').exists()).toBe(false)

    api.setOffline(false)
    await wrapper.get('[role=alert] button').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/insights/activity?tags=104')
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
  })

  it('goes to the login when a later request is refused', async () => {
    const api = fakeApi(CODES)
    const { router, wrapper } = await start('/insights/login')
    await signIn(wrapper, ADMIN)
    await router.push('/admin/users')

    api.expireSession()
    await expect(request('GET', 'admin/me')).rejects.toMatchObject({ status: 401 })
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/admin/users')
    expect(user.value).toBeNull()
  })
})

describe('public pages', () => {
  const PAGES = [
    ['/insights/imprint', 'Impressum'],
    ['/insights/privacy-policy', 'Datenschutzerklärung'],
  ]

  it.each(PAGES)('opens %s without sign-in and without header', async (path, title) => {
    fakeApi(CODES)
    const { router, wrapper } = await start(path)

    expect(router.currentRoute.value.fullPath).toBe(path)
    expect(wrapper.get('h1').text()).toBe(title)
    expect(wrapper.find('header nav').exists()).toBe(false)
  })

  it.each(PAGES)('opens %s without a connection', async (path, title) => {
    fakeApi(CODES, { offline: true })
    const { wrapper } = await start(path)

    expect(wrapper.get('h1').text()).toBe(title)
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
  })

  it('opens the 404 page for an unknown path without sign-in and without header', async () => {
    fakeApi(CODES)
    const { router, wrapper } = await start('/insights/gibt-es-nicht')

    expect(router.currentRoute.value.fullPath).toBe('/insights/gibt-es-nicht')
    expect(wrapper.get('h1').text()).toBe('Seite nicht gefunden')
    expect(wrapper.get('main a').attributes('href')).toBe('/insights/')
    expect(wrapper.find('header nav').exists()).toBe(false)
  })

  it('shows a visitor the slim header with the link to the start and the gear menu to sign in', async () => {
    fakeApi(CODES)
    const { wrapper } = await start('/insights/imprint')

    const links = wrapper.get('header').findAll('a')
    expect(links.map((link) => link.attributes('href'))).toEqual(['/insights/'])
    expect(links[0]?.attributes('aria-label')).toBe('V29 Stamm-Tracker')
    const gearButton = wrapper.get('header button[aria-label="Verwaltung"]')
    expect(gearButton.attributes('title')).toBe('Verwaltung')
    expect(gearButton.classes()).not.toContain('bg-paper')
    const entries = await openGearMenu(wrapper)
    expect(entries.map((entry) => entry.textContent!.trim())).toEqual(['Anmelden'])
    expect(entries[0]?.getAttribute('href')).toBe('/insights/login')
    expect(document.querySelector('[role=menu] [role=separator]')).toBeNull()
  })

  it('highlights the gear on the login', async () => {
    fakeApi(CODES)
    const { wrapper } = await start('/insights/login')

    expect(wrapper.get('header button[aria-label="Verwaltung"]').classes()).toContain('bg-paper')
    expect(wrapper.findAll('h1').map((heading) => heading.text())).toEqual(['Willkommen'])
  })

  it('shows a signed-in user no header on the login', async () => {
    fakeApi(CODES)
    await fetch('/api/session', { method: 'POST', body: JSON.stringify({ token: ADMIN }) })
    const { wrapper } = await start('/insights/login')

    expect(wrapper.find('header a').exists()).toBe(false)
  })

  it.each(['/insights/imprint', '/insights/login'])(
    'shows no header on %s while the sign-in check is running',
    async (path) => {
      // the server never answers, so the check stays open
      vi.stubGlobal('fetch', () => new Promise(() => {}))
      const router = createAdminRouter(createMemoryHistory())
      await router.push(path)
      const wrapper = mount(App, { global: { plugins: [router] } })

      expect(wrapper.find('header a').exists()).toBe(false)
    },
  )

  it.each(['/insights/imprint', '/insights/login'])(
    'asks only who is signed in on %s',
    async (path) => {
      const api = fakeApi(CODES)
      await start(path)

      expect(api.calls).toEqual(['GET /api/session'])
    },
  )

  it('keeps the header for a signed-in user on a direct page load', async () => {
    fakeApi(CODES)
    await fetch('/api/session', { method: 'POST', body: JSON.stringify({ token: ADMIN }) })
    const { wrapper } = await start('/insights/imprint')

    expect(wrapper.find('header nav').exists()).toBe(true)
    expect(wrapper.find('header a[href="/insights/login"]').exists()).toBe(false)
  })
})

describe('visitors and administrators', () => {
  const NAVIGATION = ['Dashboard', 'Aktivität', 'Polter', 'Stämme', 'Balken']
  const gear = 'header [aria-label="Verwaltung"]'
  const links = (wrapper: Awaited<ReturnType<typeof start>>['wrapper']) =>
    wrapper.findAll('header nav a').map((link) => link.text())

  it.each(['/insights/', '/insights/activity', '/insights/piles', '/insights/stems/104'])(
    'opens %s for a visitor while the switch is on, with navigation and the gear',
    async (path) => {
      fakeApi(CODES, { insightsPublic: true })
      const { router, wrapper } = await start(path)

      expect(router.currentRoute.value.fullPath).toBe(path)
      expect(links(wrapper)).toEqual(NAVIGATION)
      expect((await openGearMenu(wrapper)).map((entry) => entry.textContent!.trim())).toEqual([
        'Anmelden',
      ])
      expect(document.body.textContent).not.toContain('Abmelden')
      expect(wrapper.get('header').text()).not.toContain('Ada')
    },
  )

  it.each(['/admin/users', '/admin/pile-data', '/ADMIN/users'])(
    'leads a visitor from %s to the login while the switch is on',
    async (path) => {
      fakeApi(CODES, { insightsPublic: true })
      const { router } = await start(path)

      expect(router.currentRoute.value.name).toBe('login')
      expect(router.currentRoute.value.query.redirect).toBe(path)
    },
  )

  it('leads a visitor to the login and shows no header while the switch is off', async () => {
    fakeApi(CODES)
    const { router, wrapper } = await start('/insights/')

    expect(router.currentRoute.value.name).toBe('login')
    expect(wrapper.find('header nav').exists()).toBe(false)
  })

  it.each([false, true])(
    'gives an administrator navigation, name and the gear menu (switch on: %s)',
    async (open) => {
      fakeApi(CODES, { insightsPublic: open })
      await fetch('/api/session', { method: 'POST', body: JSON.stringify({ token: ADMIN }) })
      const { router, wrapper } = await start('/admin/users')

      expect(router.currentRoute.value.name).toBe('users')
      expect(links(wrapper)).toEqual(NAVIGATION)
      expect(wrapper.get(gear).classes()).toContain('bg-paper')
      const entries = await openGearMenu(wrapper)
      expect(entries.map((entry) => entry.textContent!.trim())).toEqual([
        'Nutzer',
        'Gruppen',
        'Merkmale',
        'Polter',
        'Abmelden',
      ])
      expect(wrapper.get('header').text()).toContain('Ada')
      expect(wrapper.find('header a[href="/insights/login"]').exists()).toBe(false)
    },
  )

  it('shows the visitor header after signing out while the switch is on, and loads the page anew', async () => {
    const api = fakeApi(CODES, { insightsPublic: true })
    const { router, wrapper } = await start('/insights/login')
    await signIn(wrapper, ADMIN)
    await signOutFromMenu(wrapper)
    const before = api.calls.length
    await router.push('/insights/')
    await flushPromises()

    expect(api.calls.slice(before)).toContain('GET /api/insights/dashboard')
    expect((await openGearMenu(wrapper)).map((entry) => entry.textContent!.trim())).toEqual([
      'Anmelden',
    ])
    expect(wrapper.get('header').text()).not.toContain('Ada')
  })

  it('ends the sign-in of the page when a code without access replaces the cookie', async () => {
    fakeApi(CODES, { insightsPublic: true })
    await fetch('/api/session', { method: 'POST', body: JSON.stringify({ token: ADMIN }) })
    const { wrapper } = await start('/insights/login')
    await signIn(wrapper, USER)

    expect(user.value).toBeNull()
    expect((await openGearMenu(wrapper)).map((entry) => entry.textContent!.trim())).toEqual([
      'Anmelden',
    ])
  })
})

describe('login', () => {
  it.each([
    ['AAAA-AAAA-AAAA', 'Code unbekannt oder gesperrt.'],
    [USER, 'Dieser Code hat keinen Zugang zur Administration.'],
  ])('shows why the code %s does not work and stays on the login', async (code, message) => {
    fakeApi(CODES)
    const { router, wrapper } = await start('/insights/login')
    await signIn(wrapper, code)

    expect(wrapper.get('[role=alert]').text()).toBe(message)
    expect(router.currentRoute.value.name).toBe('login')
    expect(wrapper.find('header nav').exists()).toBe(false)
  })

  it('reports a missing connection', async () => {
    fakeApi(CODES, { offline: true })
    const { wrapper } = await start('/insights/login')
    await signIn(wrapper, ADMIN)

    expect(wrapper.get('[role=alert]').text()).toBe('Keine Verbindung zum Server.')
  })

  it.each([
    ['typed in lowercase', 'k7qm4xht9rdp'],
    ['pasted with spaces and hyphens', ' k7qm 4xht-9rdp '],
  ])('formats the code as it comes in: %s', async (_, text) => {
    fakeApi(CODES)
    const { wrapper } = await start('/insights/login')
    await wrapper.get('input').setValue(text)

    expect((wrapper.get('input').element as HTMLInputElement).value).toBe(ADMIN)
  })

  it('takes the hyphen away together with the next character (backspace)', async () => {
    fakeApi(CODES)
    const { wrapper } = await start('/insights/login')
    await wrapper.get('input').setValue('K7QM4')
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('K7QM-4')
    await wrapper.get('input').setValue('K7QM-')
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('K7QM')
  })

  it('does not ask the server about an incomplete code', async () => {
    const api = fakeApi(CODES)
    const { wrapper } = await start('/insights/login')
    const before = api.calls.length
    await signIn(wrapper, 'K7QM-4XHT')

    expect(wrapper.get('[role=alert]').text()).toBe('Kein Einladungscode erkannt')
    expect(api.calls).toHaveLength(before)
  })

  it('clears the field with the clear button', async () => {
    fakeApi(CODES)
    const { wrapper } = await start('/insights/login')
    await wrapper.get('input').setValue('ABC')
    await wrapper.get('button[aria-label="Code löschen"]').trigger('click')

    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('')
  })
})

describe('sign out', () => {
  it('shows the name, signs out and sends every page back to the login', async () => {
    const api = fakeApi(CODES)
    const { router, wrapper } = await start('/insights/login')
    await signIn(wrapper, ADMIN)
    expect(wrapper.get('header').text()).toContain('Ada')

    await signOutFromMenu(wrapper)

    expect(api.calls).toContain('DELETE /api/session')
    expect(router.currentRoute.value.name).toBe('login')
    expect(wrapper.find('header nav').exists()).toBe(false)

    await router.push('/admin/users')
    expect(router.currentRoute.value.name).toBe('login')
  })
})

describe('frame', () => {
  it('marks the page of the current route in the navigation', async () => {
    fakeApi(CODES)
    const { router, wrapper } = await start('/insights/login')
    await signIn(wrapper, ADMIN)
    await router.push('/insights/activity')

    expect(wrapper.findAll('nav a').map((link) => link.text())).toEqual([
      'Dashboard',
      'Aktivität',
      'Polter',
      'Stämme',
      'Balken',
    ])
    const current = wrapper.get('nav [aria-current=page]')
    expect(current.text()).toBe('Aktivität')

    await router.push('/insights/')
    expect(wrapper.get('nav [aria-current=page]').text()).toBe('Dashboard')

    await router.push('/insights/x')
    expect(wrapper.find('nav [aria-current]').exists()).toBe(false)
  })

  it('leads to the dashboard with logo and title', async () => {
    fakeApi(CODES)
    const { router, wrapper } = await start('/insights/login')
    await signIn(wrapper, ADMIN)
    await router.push('/insights/activity')

    await wrapper.get('header a[aria-label="V29 Stamm-Tracker – Dashboard"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('dashboard')
  })

  it('shows an error if signing out fails', async () => {
    const api = fakeApi(CODES)
    const { router, wrapper } = await start('/insights/login')
    await signIn(wrapper, ADMIN)
    api.failSignOut()

    await signOutFromMenu(wrapper)

    expect(wrapper.get('[role=alert]').text()).toBe('Abmelden fehlgeschlagen.')
    expect(router.currentRoute.value.name).not.toBe('login')
  })

  it.each(['/insights/login', '/insights/'])(
    'shows the credit with the link below %s',
    async (path) => {
      fakeApi(CODES)
      const { router, wrapper } = await start('/insights/login')
      if (path === '/insights/') {
        await signIn(wrapper, ADMIN)
        await router.push(path)
      }

      const link = wrapper.get('footer a[href="https://alexandersumma.de"]')
      expect(link.text()).toBe('Alexander Summa')
      expect(wrapper.get('footer').text()).toContain('Built by')
    },
  )

  it('links the imprint and the privacy page below the login', async () => {
    fakeApi(CODES)
    const { wrapper } = await start('/insights/login')

    expect(wrapper.get('footer a[href="/insights/imprint"]').text()).toBe('Impressum')
    expect(wrapper.get('footer a[href="/insights/privacy-policy"]').text()).toBe(
      'Datenschutzerklärung',
    )
  })
})

describe('mobile menu', () => {
  type Wrapper = Awaited<ReturnType<typeof start>>['wrapper']

  const toggle = (wrapper: Wrapper) =>
    wrapper.get('header button[aria-expanded][aria-label^="Menü"]')
  const panel = (wrapper: Wrapper) => wrapper.find('header [role=dialog]')
  const entries = (wrapper: Wrapper) =>
    panel(wrapper)
      .findAll('a, button')
      .map((entry) => entry.text())

  async function openMenu(wrapper: Wrapper) {
    await toggle(wrapper).trigger('click')
    await flushPromises()
  }

  async function startSignedIn(path = '/insights/activity') {
    const api = fakeApi(CODES)
    await fetch('/api/session', { method: 'POST', body: JSON.stringify({ token: ADMIN }) })
    // attached: the focus and the dismissal of the panel need the elements in the document
    const router = createAdminRouter(createMemoryHistory())
    await router.push(path)
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await flushPromises()
    return { api, router, wrapper }
  }

  it('opens and closes with the button', async () => {
    const { wrapper } = await startSignedIn()
    expect(panel(wrapper).exists()).toBe(false)
    expect(toggle(wrapper).attributes('aria-expanded')).toBe('false')
    expect(toggle(wrapper).attributes('aria-label')).toBe('Menü öffnen')

    await openMenu(wrapper)
    expect(panel(wrapper).exists()).toBe(true)
    expect(toggle(wrapper).attributes('aria-expanded')).toBe('true')
    expect(toggle(wrapper).attributes('aria-label')).toBe('Menü schließen')

    await openMenu(wrapper)
    expect(panel(wrapper).exists()).toBe(false)
  })

  it.each([
    ['Escape', () => pressEscape()],
    [
      'a tap on the dimmed page',
      () => document.querySelector<HTMLElement>('[data-backdrop]')!.click(),
    ],
    ['the width reaching lg', () => wideScreen.dispatchEvent(new Event('change'))],
  ])('closes on %s', async (_, act) => {
    const { wrapper } = await startSignedIn()
    await openMenu(wrapper)

    act()
    await flushPromises()

    expect(panel(wrapper).exists()).toBe(false)
  })

  it('closes on a change of the route', async () => {
    const { router, wrapper } = await startSignedIn()
    await openMenu(wrapper)

    await router.push('/insights/')
    await flushPromises()

    expect(panel(wrapper).exists()).toBe(false)
  })

  it.each([
    ['Aktivität', 'activity'],
    ['Stämme', 'stems'],
  ])('closes on choosing %s, the current page too', async (label, name) => {
    const { router, wrapper } = await startSignedIn()
    await openMenu(wrapper)

    await panel(wrapper)
      .findAll('a')
      .find((link) => link.text() === label)!
      .trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe(name)
    expect(panel(wrapper).exists()).toBe(false)
  })

  it('shows a signed-in user the navigation, the settings pages and "Abmelden"', async () => {
    const { wrapper } = await startSignedIn('/admin/users')
    await openMenu(wrapper)

    expect(entries(wrapper)).toEqual([
      'Dashboard',
      'Aktivität',
      'Polter',
      'Stämme',
      'Balken',
      'Nutzer',
      'Gruppen',
      'Merkmale',
      'Polter',
      'Abmelden',
    ])
    expect(panel(wrapper).get('[aria-current=page]').text()).toBe('Nutzer')
  })

  it.each([
    [true, ['Dashboard', 'Aktivität', 'Polter', 'Stämme', 'Balken', 'Anmelden']],
    [false, ['Anmelden']],
  ])('shows a visitor no settings (switch on: %s)', async (insightsPublic, expected) => {
    fakeApi(CODES, { insightsPublic })
    const { wrapper } = await start('/insights/imprint')
    await openMenu(wrapper)

    expect(entries(wrapper)).toEqual(expected)
    expect(panel(wrapper).findAll('a').pop()!.attributes('href')).toBe('/insights/login')
  })

  async function chooseSignOut(wrapper: Wrapper) {
    await openMenu(wrapper)
    await panel(wrapper)
      .findAll('button')
      .find((button) => button.text() === 'Abmelden')!
      .trigger('click')
    await flushPromises()
  }

  it('signs out', async () => {
    const { api, router, wrapper } = await startSignedIn()
    await chooseSignOut(wrapper)

    expect(api.calls).toContain('DELETE /api/session')
    expect(router.currentRoute.value.name).toBe('login')
  })

  it('shows an error if signing out fails', async () => {
    const { api, wrapper } = await startSignedIn()
    api.failSignOut()
    await chooseSignOut(wrapper)

    expect(panel(wrapper).exists()).toBe(false)
    expect(wrapper.get('[role=alert]').text()).toBe('Abmelden fehlgeschlagen.')
  })
})
