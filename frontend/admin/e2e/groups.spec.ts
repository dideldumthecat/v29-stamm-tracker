import { test, expect, type Page } from '@playwright/test'

import { fakeApi, signIn, overflowWidth } from './helpers'

test.beforeEach(async ({ page }) => fakeApi(page))

test.describe('groups', () => {
  const open = async (page: Page, code: string) => {
    await page.goto('/insights/activity')
    await signIn(page, code)
    await page.getByRole('button', { name: 'Verwaltung', exact: true }).click()
    await expect(page.getByRole('menuitem')).toHaveText([
      'Nutzer',
      'Gruppen',
      'Merkmale',
      'Polter',
      'Abmelden',
    ])
    await page.getByRole('menuitem', { name: 'Gruppen', exact: true }).click()
    await expect(page).toHaveURL(/\/admin\/groups$/)
    await expect(page.getByText('2 Gruppen', { exact: true })).toBeVisible()
  }
  const group = (page: Page, name: string) => page.locator(`[data-group="${name}"]`)
  const card = (page: Page, name: string) =>
    page.getByRole('region', { name: `Einstellungen der Gruppe ${name}`, exact: true })

  test('lists the groups with their attributes and members, and opens one with the arrow under its chevron', async ({
    page,
  }) => {
    await open(page, 'K7QM4XHT9RDP')
    await expect(group(page, 'Sägewerk')).toContainText('2 von 10')
    await expect(group(page, 'Sägewerk')).toContainText('Bruno, Cem')
    await expect(group(page, 'V29')).toContainText('Alle')

    await group(page, 'Sägewerk').getByRole('button').click()
    await expect(card(page, 'Sägewerk')).toContainText('2 von 10 ausgewählt')
    const chevron = (await group(page, 'Sägewerk').locator('[data-chevron]').boundingBox())!
    const arrow = (await page.locator('[data-card-arrow]').boundingBox())!
    expect(Math.abs(chevron.x + chevron.width / 2 - (arrow.x + arrow.width / 2))).toBeLessThan(2)
  })

  test('chooses the attributes of a group, or all of them, and saves', async ({ page }) => {
    await open(page, 'K7QM4XHT9RDP')
    await group(page, 'Sägewerk').getByRole('button').click()

    await card(page, 'Sägewerk')
      .getByRole('checkbox', { name: /^Lagerplatz/ })
      .check()
    await expect(card(page, 'Sägewerk')).toContainText('3 von 10 ausgewählt')
    await card(page, 'Sägewerk').getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(group(page, 'Sägewerk')).toContainText('3 von 10')
    await expect(card(page, 'Sägewerk')).toHaveCount(0)

    await group(page, 'Sägewerk').getByRole('button').click()
    await card(page, 'Sägewerk')
      .getByRole('radio', { name: 'Alle Merkmale, auch künftige' })
      .check()
    await expect(card(page, 'Sägewerk').getByRole('checkbox')).toHaveCount(0)
    await card(page, 'Sägewerk').getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(group(page, 'Sägewerk')).toContainText('Alle')
  })

  test('adds a group, which starts with nothing selected, and deletes it after a question; one with users cannot be deleted', async ({
    page,
  }) => {
    await open(page, 'K7QM4XHT9RDP')
    await group(page, 'V29').getByRole('button').click()
    await expect(card(page, 'V29').getByRole('button', { name: 'Gruppe löschen' })).toBeDisabled()
    await expect(card(page, 'V29')).toContainText(
      'Nur möglich, solange die Gruppe keine Nutzer hat.',
    )

    const add = page.getByRole('button', { name: 'Gruppe hinzufügen', exact: true })
    await add.click()
    const button = (await add.boundingBox())!
    const arrow = (await page.locator('[data-add-arrow]').boundingBox())!
    expect(Math.abs(button.x + button.width / 2 - (arrow.x + arrow.width / 2))).toBeLessThan(2)
    const form = page.getByRole('region', { name: 'Gruppe hinzufügen', exact: true })
    await form.getByLabel('Name', { exact: true }).fill('Forst')
    await form.getByRole('button', { name: 'Anlegen', exact: true }).click()
    await expect(page.getByText('3 Gruppen', { exact: true })).toBeVisible()
    await expect(card(page, 'Forst')).toContainText('0 von 10 ausgewählt')

    await card(page, 'Forst').getByRole('button', { name: 'Gruppe löschen' }).click()
    await expect(page.getByRole('alertdialog')).toContainText('Forst wird gelöscht')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Gruppe löschen' }).click()
    await expect(page.getByText('2 Gruppen', { exact: true })).toBeVisible()
    await expect(group(page, 'Forst')).toHaveCount(0)
  })

  for (const width of [1000, 390]) {
    test(`stays free of sideways scrolling at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await open(page, 'K7QM4XHT9RDP')
      await group(page, 'Sägewerk').getByRole('button').click()
      await expect(card(page, 'Sägewerk')).toBeVisible()
      expect(await overflowWidth(page)).toBe(0)
    })
  }
})
