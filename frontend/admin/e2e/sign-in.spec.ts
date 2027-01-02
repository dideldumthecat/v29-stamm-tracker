import { test, expect, type Locator, type Route } from '@playwright/test'

import { fakeApi, signIn, pageWidth, overflowWidth } from './helpers'

test.beforeEach(async ({ page }) => fakeApi(page))

for (const [path, landing, heading] of [
  ['/insights/', '/insights/', 'Dashboard'],
  ['/admin/users', '/admin/users', 'Nutzer'],
]) {
  test(`${path} leads to the sign-in and, after signing in, back to the page`, async ({ page }) => {
    await page.goto(path)
    await expect(page).toHaveURL(/\/insights\/login\?redirect=/)

    await signIn(page, 'K7QM4XHT9RDP')

    await expect(page).toHaveURL(new RegExp(`${landing}$`))
    await expect(page.locator('h1')).toHaveText(heading)
    await expect(page.getByRole('banner')).toContainText('Ada')
  })
}

test('no connection at the start: a retry instead of the sign-in, then the page with its filter', async ({
  page,
}) => {
  await page.goto('/insights/login')
  await signIn(page, 'K7QM4XHT9RDP')
  await expect(page.locator('h1')).toHaveText('Dashboard')

  // the last route handler wins: the call to /session gets no answer until the handler is removed
  const noAnswer = (route: Route) => route.abort()
  await page.route('**/api/session', noAnswer)
  await page.goto('/insights/activity?tags=104')
  await expect(page.getByRole('alert')).toContainText('keine Verbindung zum Server')
  await expect(page).toHaveURL(/\/insights\/activity\?tags=104$/)

  await page.unroute('**/api/session', noAnswer)
  await page.getByRole('button', { name: 'Erneut versuchen' }).click()

  await expect(page.locator('h1')).toHaveText('Aktivität')
  await expect(page).toHaveURL(/\/insights\/activity\?tags=104$/)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('the frame: active navigation item, credit, and one 1280px column from header to footer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 900 })
  await page.goto('/insights/login')
  await expect(page.getByRole('banner').getByRole('button', { name: 'Verwaltung' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Alexander Summa', exact: true })).toBeVisible()
  await signIn(page, 'K7QM4XHT9RDP')

  // the sign-in lands on the dashboard, the only marked navigation item
  await expect(page.locator('h1')).toHaveText('Dashboard')
  const navigation = page.getByRole('navigation')
  await expect(navigation.getByRole('link')).toHaveCount(5)
  await expect(navigation.locator('[aria-current]')).toHaveText('Dashboard')
  await navigation.getByRole('link', { name: 'Aktivität', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Aktivität', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  // logo and title lead back
  await page.getByRole('link', { name: 'V29 Stamm-Tracker – Dashboard', exact: true }).click()
  await expect(page).toHaveURL(/\/insights\/$/)
  await expect(page.locator('h1')).toHaveText('Dashboard')
  const left = (locator: Locator) =>
    locator.first().evaluate((element) => element.getBoundingClientRect().left)
  // header brand, page heading and footer credit start on the same line: half of the room beside the column, + 32
  // The brand starts with the logo: an <svg> without role (decorative), so it is found inside the header landmark.
  const edge = ((await pageWidth(page)) - 1280) / 2 + 32
  expect(await left(page.getByRole('banner').locator('svg'))).toBe(edge)
  expect(await left(page.getByRole('heading', { level: 1 }))).toBe(edge)
  await expect(page.getByRole('contentinfo')).toContainText('Built by')
  await expect(page.getByRole('link', { name: 'Alexander Summa', exact: true })).toHaveAttribute(
    'href',
    'https://alexandersumma.de',
  )
})

for (const width of [1000, 390]) {
  test(`no horizontal scroll at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/insights/')
    await signIn(page, 'K7QM4XHT9RDP')
    await expect(page.getByRole('banner')).toBeVisible()
    expect(await overflowWidth(page)).toBe(0)
  })
}

test('formats the code while typing and refuses an incomplete one without asking the server', async ({
  page,
}) => {
  let asked = false
  await page.route('**/api/session', (route) => {
    // the check on page load is a GET; only a sign-in attempt counts
    if (route.request().method() !== 'POST') return route.fallback()
    asked = true
    return route.fulfill({ status: 401 })
  })
  await page.goto('/insights/login')
  const field = page.getByLabel('Einladungscode')

  await field.pressSequentially('k7qm4')
  await expect(field).toHaveValue('K7QM-4')
  await field.press('Backspace')
  await expect(field).toHaveValue('K7QM')

  await field.fill('k7qm 4xht')
  await expect(field).toHaveValue('K7QM-4XHT')
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Kein Einladungscode erkannt')
  expect(asked).toBe(false)
})

test('an unknown code is refused', async ({ page }) => {
  await page.goto('/insights/login')
  await signIn(page, 'AAAA-AAAA-AAAA')
  await expect(page.getByRole('alert')).toHaveText('Code unbekannt oder gesperrt.')
  await expect(page).toHaveURL(/\/insights\/login/)
})

test('a code of the role user has no access, on any page', async ({ page }) => {
  await page.goto('/admin/users')
  await signIn(page, 'w3zv8nbc2f6g')
  await expect(page.getByRole('alert')).toHaveText(
    'Dieser Code hat keinen Zugang zur Administration.',
  )

  await page.goto('/admin/users')
  await expect(page).toHaveURL(/\/insights\/login/)
})

test('a visitor reads the dashboard but not the settings while the switch is on', async ({
  page,
}) => {
  // the handler registered last wins over the one from beforeEach
  await fakeApi(page, { insightsPublic: true })
  await page.goto('/insights/')

  await expect(page.locator('h1')).toHaveText('Dashboard')
  // the gear opens only the way to the login for a visitor; below `lg` the header has the menu button instead (mobile-menu.spec.ts)
  await page.setViewportSize({ width: 1280, height: 800 })
  const gear = page.getByRole('banner').getByRole('button', { name: 'Verwaltung' })
  await gear.press('Enter')
  await expect(page.getByRole('menuitem')).toHaveText(['Anmelden'])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(gear).toBeFocused()
  await expect(page).toHaveURL(/\/insights\/$/)

  await gear.click()
  await page.getByRole('menuitem', { name: 'Anmelden' }).click()
  await expect(page).toHaveURL(/\/insights\/login$/)

  await page.goto('/admin/users')
  await expect(page).toHaveURL(/\/insights\/login\?redirect=/)
})

test('signing out by keyboard leads every page back to the sign-in', async ({ page }) => {
  // the menu of the gear; the menu of narrow windows is in mobile-menu.spec.ts
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/insights/')
  await signIn(page, 'K7QM4XHT9RDP')
  await expect(page.locator('h1')).toHaveText('Dashboard')
  await page.getByRole('button', { name: 'Verwaltung', exact: true }).press('Enter')
  await page.keyboard.press('End')
  await expect(page.getByRole('menuitem', { name: 'Abmelden', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/insights\/login$/)

  await page.goto('/admin/users')
  await expect(page).toHaveURL(/\/insights\/login\?redirect=/)
})

test('a redirect outside the two areas is ignored', async ({ page }) => {
  await page.goto('/insights/login?redirect=/')
  await signIn(page, 'K7QM4XHT9RDP')
  await expect(page).toHaveURL(/\/insights\/$/)
  await expect(page.locator('h1')).toHaveText('Dashboard')
})

test('every settings page survives a reload', async ({ page }) => {
  await page.goto('/insights/login')
  await signIn(page, 'K7QM4XHT9RDP')
  await expect(page.locator('h1')).toHaveText('Dashboard')

  for (const path of ['/admin/users', '/admin/groups', '/admin/attributes', '/admin/pile-data']) {
    await page.goto(path)
    await page.reload()
    await expect(page).toHaveURL(new RegExp(`${path}$`))
    await expect(page.locator('h1')).toBeVisible()
    await expect(page.locator('h1')).not.toHaveText('Seite nicht gefunden')
  }
})
