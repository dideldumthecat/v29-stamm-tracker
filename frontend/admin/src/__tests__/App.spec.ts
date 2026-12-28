import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'

import { request } from '@/api/client'
import { user } from '@/auth'
import { createAdminRouter } from '@/router'
import App from '../App.vue'
import { fakeApi } from './fakeApi'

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

beforeEach(() => {
  user.value = undefined
})
afterEach(() => vi.unstubAllGlobals())

describe('router guard', () => {
  it('sends a visitor without sign-in to the login and back after signing in', async () => {
    const api = fakeApi(CODES)
    const { router, wrapper } = await start('/users?y=1')

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/users?y=1')

    await signIn(wrapper, ADMIN)

    expect(router.currentRoute.value.fullPath).toBe('/users?y=1')
    expect(wrapper.get('h1').text()).toBe('Nutzer')
    expect(api.calls.slice(0, 3)).toEqual([
      'GET /api/session',
      'POST /api/session',
      'GET /api/admin/me',
    ])
  })

  it('asks the server only once per page load', async () => {
    const api = fakeApi(CODES)
    const { router, wrapper } = await start('/login')
    await signIn(wrapper, ADMIN)
    const checks = () => api.calls.filter((call) => call === 'GET /api/session').length
    const afterSignIn = checks()
    await router.push('/users')
    await router.push('/activity')

    expect(checks()).toBe(afterSignIn)
  })

  it('ignores a redirect to another site', async () => {
    fakeApi(CODES)
    const { router, wrapper } = await start('/login?redirect=//evil.example')
    await signIn(wrapper, ADMIN)

    expect(router.currentRoute.value.fullPath).toBe('/')
  })

  it('opens the dashboard for "/" and shows the 404 page for an unknown path', async () => {
    fakeApi(CODES)
    const { router, wrapper } = await start('/login')
    await signIn(wrapper, ADMIN)
    await router.push('/')
    expect(router.currentRoute.value.name).toBe('dashboard')
    expect(wrapper.get('h1').text()).toBe('Dashboard')

    await router.push('/gibt-es-nicht')
    expect(wrapper.get('h1').text()).toBe('Seite nicht gefunden')
    expect(wrapper.find('header nav').exists()).toBe(true)
  })

  it('shows a retry instead of the login when the server cannot be reached, and opens the page with its URL after it', async () => {
    const api = fakeApi(CODES)
    await fetch('/api/session', { method: 'POST', body: JSON.stringify({ token: ADMIN }) })
    api.setOffline(true)
    const { router, wrapper } = await start('/x')
    // mounting runs the guard for the start of the memory history ("/"); the real browser starts at the page itself
    await router.push('/activity?tags=104')
    await flushPromises()

    expect(router.currentRoute.value.name).not.toBe('login')
    expect(wrapper.get('[role=alert]').text()).toContain('keine Verbindung zum Server')
    expect(wrapper.find('input').exists()).toBe(false)

    api.setOffline(false)
    await wrapper.get('[role=alert] button').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/activity?tags=104')
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
  })

  it('goes to the login when a later request is refused', async () => {
    const api = fakeApi(CODES)
    const { router, wrapper } = await start('/login')
    await signIn(wrapper, ADMIN)
    await router.push('/users')

    api.expireSession()
    await expect(request('GET', 'admin/me')).rejects.toMatchObject({ status: 401 })
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/users')
    expect(user.value).toBeNull()
  })
})

describe('public pages', () => {
  const PAGES = [
    ['/imprint', 'Impressum'],
    ['/privacy-policy', 'Datenschutzerklärung'],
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
    const { router, wrapper } = await start('/gibt-es-nicht')

    expect(router.currentRoute.value.fullPath).toBe('/gibt-es-nicht')
    expect(wrapper.get('h1').text()).toBe('Seite nicht gefunden')
    expect(wrapper.get('main a').attributes('href')).toBe('/')
    expect(wrapper.find('header nav').exists()).toBe(false)
  })

  it('shows a visitor the slim header with links to the start and the login', async () => {
    fakeApi(CODES)
    const { wrapper } = await start('/imprint')

    const links = wrapper.get('header').findAll('a')
    expect(links.map((link) => link.attributes('href'))).toEqual(['/', '/login'])
    expect(links[0]?.attributes('aria-label')).toBe('V29 Stamm-Tracker')
    expect(links[1]?.text()).toBe('Anmelden')
    expect(wrapper.find('header button').exists()).toBe(false)
  })

  it('shows a visitor the slim header without "Anmelden" on the login', async () => {
    fakeApi(CODES)
    const { wrapper } = await start('/login')

    const links = wrapper.get('header').findAll('a')
    expect(links.map((link) => link.attributes('href'))).toEqual(['/'])
    expect(wrapper.findAll('h1').map((heading) => heading.text())).toEqual([
      'Administration – Login',
    ])
  })

  it('shows a signed-in user no header on the login', async () => {
    fakeApi(CODES)
    await fetch('/api/session', { method: 'POST', body: JSON.stringify({ token: ADMIN }) })
    const { wrapper } = await start('/login')

    expect(wrapper.find('header a').exists()).toBe(false)
  })

  it.each(['/imprint', '/login'])(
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

  it.each(['/imprint', '/login'])('asks only who is signed in on %s', async (path) => {
    const api = fakeApi(CODES)
    await start(path)

    expect(api.calls).toEqual(['GET /api/session'])
  })

  it('keeps the header for a signed-in user on a direct page load', async () => {
    fakeApi(CODES)
    await fetch('/api/session', { method: 'POST', body: JSON.stringify({ token: ADMIN }) })
    const { wrapper } = await start('/imprint')

    expect(wrapper.find('header nav').exists()).toBe(true)
    expect(wrapper.find('header a[href="/login"]').exists()).toBe(false)
  })
})

describe('login', () => {
  it.each([
    ['AAAA-AAAA-AAAA', 'Code unbekannt oder gesperrt.'],
    [USER, 'Dieser Code hat keinen Zugang zur Administration.'],
  ])('shows why the code %s does not work and stays on the login', async (code, message) => {
    fakeApi(CODES)
    const { router, wrapper } = await start('/login')
    await signIn(wrapper, code)

    expect(wrapper.get('[role=alert]').text()).toBe(message)
    expect(router.currentRoute.value.name).toBe('login')
    expect(wrapper.find('header nav').exists()).toBe(false)
  })

  it('reports a missing connection', async () => {
    fakeApi(CODES, { offline: true })
    const { wrapper } = await start('/login')
    await signIn(wrapper, ADMIN)

    expect(wrapper.get('[role=alert]').text()).toBe('Keine Verbindung zum Server.')
  })

  it.each([
    ['typed in lowercase', 'k7qm4xht9rdp'],
    ['pasted with spaces and hyphens', ' k7qm 4xht-9rdp '],
  ])('formats the code as it comes in: %s', async (_, text) => {
    fakeApi(CODES)
    const { wrapper } = await start('/login')
    await wrapper.get('input').setValue(text)

    expect((wrapper.get('input').element as HTMLInputElement).value).toBe(ADMIN)
  })

  it('takes the hyphen away together with the next character (backspace)', async () => {
    fakeApi(CODES)
    const { wrapper } = await start('/login')
    await wrapper.get('input').setValue('K7QM4')
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('K7QM-4')
    await wrapper.get('input').setValue('K7QM-')
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('K7QM')
  })

  it('does not ask the server about an incomplete code', async () => {
    const api = fakeApi(CODES)
    const { wrapper } = await start('/login')
    const before = api.calls.length
    await signIn(wrapper, 'K7QM-4XHT')

    expect(wrapper.get('[role=alert]').text()).toBe('Kein Einladungscode erkannt')
    expect(api.calls).toHaveLength(before)
  })

  it('clears the field with the × button', async () => {
    fakeApi(CODES)
    const { wrapper } = await start('/login')
    await wrapper.get('input').setValue('ABC')
    await wrapper.get('button[aria-label="Code löschen"]').trigger('click')

    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('')
  })
})

describe('sign out', () => {
  it('shows the name, signs out and sends every page back to the login', async () => {
    const api = fakeApi(CODES)
    const { router, wrapper } = await start('/login')
    await signIn(wrapper, ADMIN)
    expect(wrapper.get('header').text()).toContain('Ada')

    await wrapper.get('button[aria-label="Abmelden"]').trigger('click')
    await flushPromises()

    expect(api.calls).toContain('DELETE /api/session')
    expect(router.currentRoute.value.name).toBe('login')
    expect(wrapper.find('header nav').exists()).toBe(false)

    await router.push('/users')
    expect(router.currentRoute.value.name).toBe('login')
  })
})

describe('frame', () => {
  it('marks the page of the current route in the navigation', async () => {
    fakeApi(CODES)
    const { router, wrapper } = await start('/login')
    await signIn(wrapper, ADMIN)
    await router.push('/activity')

    expect(wrapper.findAll('nav a').map((link) => link.text())).toEqual([
      'Dashboard',
      'Aktivität',
      'Polter',
      'Stämme',
      'Balken',
    ])
    const current = wrapper.get('nav [aria-current=page]')
    expect(current.text()).toBe('Aktivität')

    await router.push('/')
    expect(wrapper.get('nav [aria-current=page]').text()).toBe('Dashboard')

    await router.push('/x')
    expect(wrapper.find('nav [aria-current]').exists()).toBe(false)
  })

  it('leads to the dashboard with logo and title', async () => {
    fakeApi(CODES)
    const { router, wrapper } = await start('/login')
    await signIn(wrapper, ADMIN)
    await router.push('/activity')

    await wrapper.get('header a[aria-label="V29 Stamm-Tracker – Dashboard"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('dashboard')
  })

  it('keeps the sign-out button with the name "Abmelden" and shows an error if it fails', async () => {
    const api = fakeApi(CODES)
    const { router, wrapper } = await start('/login')
    await signIn(wrapper, ADMIN)
    api.failSignOut()

    const button = wrapper.get('button[aria-label="Abmelden"]')
    expect(button.attributes('title')).toBe('Abmelden')
    await button.trigger('click')
    await flushPromises()

    expect(wrapper.get('[role=alert]').text()).toBe('Abmelden fehlgeschlagen.')
    expect(router.currentRoute.value.name).not.toBe('login')
  })

  it.each(['/login', '/'])('shows the credit with the link below %s', async (path) => {
    fakeApi(CODES)
    const { router, wrapper } = await start('/login')
    if (path === '/') {
      await signIn(wrapper, ADMIN)
      await router.push(path)
    }

    const link = wrapper.get('footer a[href="https://alexandersumma.de"]')
    expect(link.text()).toBe('Alexander Summa')
    expect(wrapper.get('footer').text()).toContain('Built by')
  })

  it('links the imprint and the privacy page below the login', async () => {
    fakeApi(CODES)
    const { wrapper } = await start('/login')

    expect(wrapper.get('footer a[href="/imprint"]').text()).toBe('Impressum')
    expect(wrapper.get('footer a[href="/privacy-policy"]').text()).toBe('Datenschutzerklärung')
  })
})
