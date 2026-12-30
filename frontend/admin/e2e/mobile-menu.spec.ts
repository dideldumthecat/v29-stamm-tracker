import { test, expect, type Page } from '@playwright/test'

import { fakeApi, signIn, signOut, mainNavigation } from './helpers'

test.beforeEach(async ({ page }) => fakeApi(page))

const openButton = (page: Page) => page.getByRole('button', { name: 'Menü öffnen', exact: true })
const menu = (page: Page) => page.getByRole('dialog', { name: 'Menü', exact: true })
const headerOverflow = (page: Page) =>
  page.getByRole('banner').evaluate((header) => header.scrollWidth - header.clientWidth)

for (const width of [320, 390]) {
  test(`header and menu fit into ${width}px and lead to the settings`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/insights/login?redirect=/insights/imprint')
    await signIn(page, 'K7QM4XHT9RDP')
    await expect(page.getByRole('button', { name: 'Verwaltung' })).toHaveCount(0)
    expect(await headerOverflow(page)).toBe(0)

    await openButton(page).click()
    await expect(menu(page)).toBeVisible()
    expect(await headerOverflow(page)).toBe(0)
    await menu(page).getByRole('link', { name: 'Gruppen', exact: true }).click()

    await expect(page).toHaveURL(/\/admin\/groups$/)
    await expect(menu(page)).toHaveCount(0)
    await openButton(page).click()
    await expect(menu(page).getByRole('link', { name: 'Gruppen', exact: true })).toHaveCSS(
      'background-color',
      'rgb(255, 255, 255)',
    )
  })
}

test('the menu closes on Escape, a tap on the dimmed page and widening', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/insights/')
  await signIn(page, 'K7QM4XHT9RDP')

  await openButton(page).click()
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)

  await openButton(page).click()
  await page.mouse.click(195, 780)
  await expect(menu(page)).toHaveCount(0)

  await openButton(page).click()
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(menu(page)).toHaveCount(0)
})

test('a visitor gets the navigation and "Anmelden", and signing out leads to the sign-in', async ({
  page,
}) => {
  // the handler registered last wins over the one from beforeEach
  await fakeApi(page, { insightsPublic: true })
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/insights/')

  const navigation = await mainNavigation(page)
  await expect(navigation.getByRole('link')).toHaveCount(5)
  await expect(menu(page).getByRole('navigation', { name: 'Verwaltung' })).toHaveCount(0)
  await menu(page).getByRole('link', { name: 'Anmelden', exact: true }).click()
  await expect(page).toHaveURL(/\/insights\/login$/)

  await signIn(page, 'K7QM4XHT9RDP')
  await expect(page.locator('h1')).toHaveText('Dashboard')
  await signOut(page)
  await expect(page).toHaveURL(/\/insights\/login$/)
})
