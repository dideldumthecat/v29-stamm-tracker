import { expect, type Page } from '@playwright/test'
import dashboardFixture from '@v29/shared/fixtures/dashboard-response.json' with { type: 'json' }
import pileCardsFixture from '@v29/shared/fixtures/pile-cards-response.json' with { type: 'json' }
import keyFiguresFixture from '@v29/shared/fixtures/key-figures-response.json' with { type: 'json' }
import { activityAnswer } from '../src/__tests__/fakeActivity'
import { createFakeAttributes } from '../src/__tests__/fakeAttributes'
import { createFakeGroups } from '../src/__tests__/fakeGroups'
import { createFakePiles } from '../src/__tests__/fakePiles'
import { createFakeUsers } from '../src/__tests__/fakeUsers'
import { snapshotFixture, stemPhotos } from '../src/__tests__/fakeSnapshot'

/**
 * The API is imitated in the browser (no backend needed): GET/POST/DELETE /api/session and GET /api/admin/me
 * behave like the real ones, with one code per role; GET /api/insights/activity answers from the fixture of the
 * 31 October (one page; the test of "Ältere laden" asks for smaller pages). `insightsPublic` is the server's
 * feature switch: with it, the read-only endpoints below /api/insights/ answer visitors too.
 */
export async function fakeApi(page: Page, { insightsPublic = false } = {}) {
  const codes: Record<string, string> = {
    'K7QM-4XHT-9RDP': 'admin',
    'W3ZV-8NBC-2F6G': 'user',
    'S4PA-2DM1-N8QX': 'superadmin',
  }
  let role: string | null = null
  const attributes = createFakeAttributes()
  const users = createFakeUsers()
  const groups = createFakeGroups()
  const piles = createFakePiles()
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const call = `${request.method()} ${path}`
    if (call === 'POST /api/session') {
      const granted = codes[request.postDataJSON().token]
      if (!granted) return route.fulfill({ status: 401 })
      role = granted
      return route.fulfill({ json: { user: { id: 'x', name: 'Ada' } } })
    }
    if (call === 'GET /api/session') {
      const signedIn = role && role !== 'user'
      const user = signedIn ? { id: 'x', name: 'Ada', role } : null
      return route.fulfill({ json: { user, insights_public: insightsPublic } })
    }
    const mayRead = insightsPublic || (role !== null && role !== 'user')
    if (call === 'DELETE /api/session') {
      role = null
      return route.fulfill({ status: 204 })
    }
    if (call === 'GET /api/admin/me') {
      if (!role) return route.fulfill({ status: 401 })
      if (role === 'user') return route.fulfill({ status: 403 })
      return route.fulfill({ json: { user: { id: 'x', name: 'Ada', role } } })
    }
    if (call === 'GET /api/insights/activity') {
      if (!mayRead) return route.fulfill({ status: 401 })
      const answer = activityAnswer(new URL(request.url()).searchParams)
      return answer ? route.fulfill({ json: answer }) : route.fulfill({ status: 400 })
    }
    if (call === 'GET /api/insights/snapshot') {
      return mayRead ? route.fulfill({ json: snapshotFixture }) : route.fulfill({ status: 401 })
    }
    if (call === 'GET /api/insights/dashboard') {
      return mayRead ? route.fulfill({ json: dashboardFixture }) : route.fulfill({ status: 401 })
    }
    if (call === 'GET /api/insights/pile-cards') {
      return mayRead ? route.fulfill({ json: pileCardsFixture }) : route.fulfill({ status: 401 })
    }
    if (/^GET \/api\/insights\/timber-items\/[^/]+\/key-figures$/.test(call)) {
      return mayRead ? route.fulfill({ json: keyFiguresFixture }) : route.fulfill({ status: 401 })
    }
    if (path.startsWith('/api/admin/attributes')) {
      if (!role) return route.fulfill({ status: 401 })
      const answer = attributes.handle(request.method(), path, request.postDataJSON())
      return route.fulfill({ status: answer?.status ?? 404, json: answer?.json })
    }
    if (path.startsWith('/api/admin/piles')) {
      if (!role) return route.fulfill({ status: 401 })
      const body = request.postData() ? request.postDataJSON() : undefined
      const answer = piles.handle(request.method(), path, body)
      return route.fulfill({ status: answer?.status ?? 404, json: answer?.json })
    }
    if (path.startsWith('/api/admin/groups')) {
      if (!role) return route.fulfill({ status: 401 })
      const body = request.postData() ? request.postDataJSON() : undefined
      const answer = groups.handle(request.method(), path, body)
      return route.fulfill({ status: answer?.status ?? 404, json: answer?.json })
    }
    if (path.startsWith('/api/admin/users')) {
      if (!role) return route.fulfill({ status: 401 })
      const body = request.postData() ? request.postDataJSON() : undefined
      const answer = users.handle(request.method(), path, body, role)
      return route.fulfill({ status: answer?.status ?? 404, json: answer?.json })
    }
    if (call.startsWith('GET /api/photos/')) {
      // the second photo of the stem is not uploaded yet
      if (call.endsWith(stemPhotos[1])) return route.fulfill({ status: 404 })
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#888"/></svg>'
      return route.fulfill({ body: svg, contentType: 'image/svg+xml' })
    }
    return route.fulfill({ status: 404 })
  })
}

export async function signIn(page: Page, code: string) {
  await page.getByLabel('Einladungscode').fill(code)
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
}

// Below `lg` the header shows a menu button instead of the navigation and the gear.
const isNarrow = (page: Page) => page.viewportSize()!.width < 1024
const openMenu = (page: Page) =>
  page.getByRole('button', { name: 'Menü öffnen', exact: true }).click()

/** The main navigation of the header; in a narrow window it opens the menu first. */
export async function mainNavigation(page: Page) {
  if (isNarrow(page)) await openMenu(page)
  return page.getByRole('navigation', { name: 'Hauptnavigation', exact: true })
}

// A visitor has the gear too: the menu is opened only after the sign-in has left its page.
async function openGearMenu(page: Page) {
  await expect(page).not.toHaveURL(/\/insights\/login/)
  await page.getByRole('button', { name: 'Verwaltung', exact: true }).click()
}

export async function openSettingsPage(page: Page, name: string) {
  if (isNarrow(page)) {
    await openMenu(page)
    const settings = page.getByRole('navigation', { name: 'Verwaltung', exact: true })
    await settings.getByRole('link', { name, exact: true }).click()
  } else {
    await openGearMenu(page)
    await page.getByRole('menuitem', { name, exact: true }).click()
  }
}

export async function signOut(page: Page) {
  if (isNarrow(page)) {
    await openMenu(page)
    await page.getByRole('button', { name: 'Abmelden', exact: true }).click()
  } else {
    await openGearMenu(page)
    await page.getByRole('menuitem', { name: 'Abmelden', exact: true }).click()
  }
}

// The page keeps the place of a scrollbar free (scrollbar-gutter, main.css), also where the test browser draws none:
// what is as wide as the window is as wide as the body, not as the viewport.
export const pageWidth = (page: Page) =>
  page.evaluate(() => document.body.getBoundingClientRect().width)
// How far the content reaches beyond that width: 0 without horizontal scrolling.
export const overflowWidth = async (page: Page) =>
  (await page.evaluate(() => document.documentElement.scrollWidth)) - (await pageWidth(page))

/**
 * For tests of the filter row on the phone project: below 640 px the filters are in a panel (filter-panel.spec.ts), so these
 * tests run at tablet width. It is tall: the emulated phone misplaces a click after scrolling.
 */
export async function withFilterRow(page: Page) {
  const size = page.viewportSize()!
  if (size.width < 640) await page.setViewportSize({ width: 768, height: 1200 })
}

// the sticky bar with the count and the chips (ResultsBar)
// A filter button and its pop-up are named after the filter, plus the number of ticks once it is active ("Person", "Person 2").
export const filterName = (name: string) => new RegExp(`^${name}( \\d+)?$`)

export const resultsBar = (page: Page) =>
  page.getByRole('region', { name: 'Ergebnisse', exact: true })
