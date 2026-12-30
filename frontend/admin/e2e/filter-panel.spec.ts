import { test, expect } from '@playwright/test'

import { fakeApi, signIn, resultsBar } from './helpers'

test.beforeEach(async ({ page }) => fakeApi(page))

test('at phone width the filters are in a panel: set one, close it, remove it by its chip', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/insights/stems')
  await signIn(page, 'K7QM4XHT9RDP')

  const filter = page.getByRole('button', { name: 'Filter', exact: true })
  await expect(page.getByLabel('Kennung', { exact: true })).toBeHidden()
  await filter.click()

  const panel = page.getByRole('dialog', { name: 'Filter', exact: true })
  await panel.getByLabel('Kennung', { exact: true }).fill('104')
  await expect(page).toHaveURL(/\?tags=104$/)
  const sheet = (await panel.boundingBox())!
  expect(sheet.x + sheet.width).toBeLessThanOrEqual(390)
  await panel.getByRole('button', { name: /anzeigen$/ }).click()
  await expect(panel).toBeHidden()

  // The page scrolls sideways for the table only, not for the bar
  expect((await resultsBar(page).boundingBox())!.width).toBeLessThanOrEqual(390)
  const badge = page.getByRole('button', { name: 'Filter 1', exact: true })
  await expect(badge).toBeVisible()
  const button = (await badge.boundingBox())!
  const arrow = (await page
    .getByRole('button', { name: 'Tabelle nach links scrollen', exact: true })
    .boundingBox())!
  expect(button.y).toBeGreaterThanOrEqual(arrow.y + arrow.height)

  await page.getByRole('button', { name: 'Filter Kennung entfernen', exact: true }).click()
  await expect(page).toHaveURL(/\/insights\/stems$/)
  await expect(filter).toBeFocused()
})
