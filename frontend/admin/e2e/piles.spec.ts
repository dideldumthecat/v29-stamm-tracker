import { test, expect, type Page } from '@playwright/test'

import { fakeApi, signIn } from './helpers'

test.beforeEach(async ({ page }) => fakeApi(page))

test.describe('pile cards', () => {
  test('the page Polter lists the cards, newest pile first', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/insights/activity')
    await signIn(page, 'K7QM4XHT9RDP')
    await page.getByRole('navigation').getByRole('link', { name: 'Polter', exact: true }).click()
    await expect(page).toHaveURL(/\/insights\/piles$/)
    await expect(page.locator('h1')).toHaveText('Polter')
    await expect(page.getByText('Zuletzt angelegter Polter oben.')).toBeVisible()
    await expect(page.locator('h2')).toHaveText([
      '2601-010170 (Lindenallee)',
      '2601-010160 (Waldweg Nord)',
      '2601-010145 (Krummes F)',
    ])
    await expect(page.getByRole('button', { name: /: nach (links|rechts) scrollen$/ })).toHaveCount(
      0,
    )
  })
})

test.describe('piles', () => {
  const pile = (page: Page, label: string) => page.locator(`[data-pile="${label}"]`)
  const card = (page: Page, label: string) =>
    page.getByRole('region', { name: `Polter ${label} bearbeiten`, exact: true })

  test.beforeEach(async ({ page }) => {
    await page.goto('/insights/activity')
    await signIn(page, 'K7QM4XHT9RDP')
    await page.getByRole('button', { name: 'Verwaltung', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Polter', exact: true }).click()
    await expect(page).toHaveURL(/\/admin\/pile-data$/)
    await expect(page.getByText('4 Polter', { exact: true })).toBeVisible()
  })

  test('adds a pile with a position in degrees, minutes and seconds', async ({ page }) => {
    await page.getByRole('button', { name: 'Polter hinzufügen', exact: true }).click()
    await page.getByLabel('Nummer', { exact: false }).fill('2601-010145')
    await page.getByLabel('Lagerort', { exact: true }).fill('Krummes F')
    await page.getByLabel('Raummeter', { exact: true }).fill('51,52')
    await page.getByLabel('Breite (Nord)', { exact: true }).fill(`51°24'47"`)
    await page.getByLabel('Länge (Ost)', { exact: true }).fill('13°03′38″')
    await expect(page.getByText('= 51,413056', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Speichern', exact: true }).click()

    await expect(page.getByText('5 Polter', { exact: true })).toBeVisible()
    await expect(pile(page, '2601-010145 (Krummes F)')).toContainText('51,52 Rm')
  })

  test('asks for the number when it is missing', async ({ page }) => {
    await page.getByRole('button', { name: 'Polter hinzufügen', exact: true }).click()
    await page.getByLabel('Lagerort', { exact: true }).fill('Am Bach')
    await page.getByRole('button', { name: 'Speichern', exact: true }).click()

    await expect(page.getByRole('alert')).toHaveText('Bitte eine Nummer eingeben.')
    await expect(page.getByText('4 Polter', { exact: true })).toBeVisible()
  })

  test('edits a pile: the label follows number and location', async ({ page }) => {
    await pile(page, '01').getByRole('button').click()
    await card(page, '01').getByLabel('Nummer', { exact: false }).fill('2601-010145')
    await card(page, '01').getByLabel('Lagerort', { exact: true }).fill('Krummes F')
    await card(page, '01').getByRole('button', { name: 'Speichern', exact: true }).click()

    await expect(pile(page, '2601-010145 (Krummes F)')).toBeVisible()
    await expect(pile(page, '01')).toHaveCount(0)
    await expect(card(page, '01')).toHaveCount(0)
  })
})
