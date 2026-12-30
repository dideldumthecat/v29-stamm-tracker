import { test, expect, type Page } from '@playwright/test'

import { fakeApi, signIn, overflowWidth } from './helpers'

test.beforeEach(async ({ page }) => fakeApi(page))

test.describe('users', () => {
  // The clipboard of a headless browser is not readable without permissions: the copied text is kept on the window
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text: string) =>
            ((window as never as { copied: string }).copied = text),
        },
      })
    })
    await page.goto('/insights/activity')
  })

  const open = async (page: Page, code: string) => {
    await signIn(page, code)
    await page.getByRole('button', { name: 'Verwaltung', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Nutzer', exact: true }).click()
    await expect(page).toHaveURL(/\/admin\/users$/)
    await expect(page.getByText('5 Nutzer', { exact: true })).toBeVisible()
  }
  const user = (page: Page, name: string) => page.locator(`[data-user="${name}"]`)
  const card = (page: Page, name: string) =>
    page.getByRole('region', { name: `Einstellungen von ${name}`, exact: true })
  const toggle = (page: Page, name: string) => user(page, name).getByRole('button')

  test('adds a user: the form closes and the new user is open with the code, which is copied', async ({
    page,
  }) => {
    await open(page, 'K7QM4XHT9RDP')

    await page.getByRole('button', { name: 'Nutzer hinzufügen', exact: true }).click()
    await page.getByLabel('Name', { exact: true }).fill('Eva')
    await page.getByRole('button', { name: 'Anlegen', exact: true }).click()

    await expect(page.getByText('6 Nutzer', { exact: true })).toBeVisible()
    await expect(user(page, 'Eva')).toBeVisible()
    await expect(card(page, 'Eva')).toContainText('N1AA-BBBB-CCCC')
    await expect(page.locator('[data-add-arrow]')).toHaveCount(0)

    await card(page, 'Eva').getByRole('button', { name: 'Code kopieren', exact: true }).click()
    await expect(
      card(page, 'Eva').getByRole('button', { name: 'Kopiert', exact: true }),
    ).toBeVisible()
    expect(await page.evaluate(() => (window as never as { copied: string }).copied)).toBe(
      'N1AA-BBBB-CCCC',
    )
  })

  test('opens one user at a time; the arrow sits under the chevron of the row', async ({
    page,
  }) => {
    await open(page, 'K7QM4XHT9RDP')

    await toggle(page, 'Bruno').click()
    await expect(card(page, 'Bruno')).toContainText('nicht gespeichert')
    await toggle(page, 'Dora').click()
    await expect(card(page, 'Bruno')).toHaveCount(0)
    await expect(card(page, 'Dora')).toContainText('Wird aus Sicherheitsgründen nicht gespeichert.')

    const chevron = (await user(page, 'Dora').locator('[data-chevron]').boundingBox())!
    const arrow = (await page.locator('[data-card-arrow]').boundingBox())!
    expect(Math.abs(chevron.x + chevron.width / 2 - (arrow.x + arrow.width / 2))).toBeLessThan(2)
  })

  test('the arrow of the add card points at the button', async ({ page }) => {
    await open(page, 'K7QM4XHT9RDP')
    const add = page.getByRole('button', { name: 'Nutzer hinzufügen', exact: true })
    await add.click()

    const button = (await add.boundingBox())!
    const arrow = (await page.locator('[data-add-arrow]').boundingBox())!
    expect(Math.abs(button.x + button.width / 2 - (arrow.x + arrow.width / 2))).toBeLessThan(2)
  })

  test('opens and closes a user by a click anywhere in the row, but not the superadmin', async ({
    page,
  }) => {
    await open(page, 'K7QM4XHT9RDP')

    // The button covers the row, so Playwright would call it "intercepting" a click on a cell: click at the position instead
    const clickCell = async (name: string) => {
      const box = (await user(page, name).locator('td').nth(1).boundingBox())!
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    }
    await clickCell('Bruno')
    await expect(card(page, 'Bruno')).toBeVisible()
    await clickCell('Bruno')
    await expect(card(page, 'Bruno')).toHaveCount(0)

    await clickCell('Ada')
    await expect(page.locator('section[aria-label^="Einstellungen von"]')).toHaveCount(0)
  })

  test('renews the code after a question, which makes the old one invalid', async ({ page }) => {
    await open(page, 'K7QM4XHT9RDP')
    await toggle(page, 'Bruno').click()

    await card(page, 'Bruno').getByRole('button', { name: 'Neuer Code', exact: true }).click()
    const dialog = page.getByRole('alertdialog', {
      name: 'Neuen Code für Bruno erzeugen?',
      exact: true,
    })
    await expect(dialog).toContainText('werden abgemeldet')
    await dialog.getByRole('button', { name: 'Neuen Code erzeugen', exact: true }).click()

    await expect(card(page, 'Bruno')).toContainText('N1AA-BBBB-CCCC')
    await expect(card(page, 'Bruno')).toContainText('nur dieses eine Mal')
    await expect(card(page, 'Bruno').getByRole('img', { name: 'Warnung' })).toBeVisible()
    // closed and opened again: the code is gone
    await toggle(page, 'Bruno').click()
    await toggle(page, 'Bruno').click()
    await expect(card(page, 'Bruno')).not.toContainText('N1AA-BBBB-CCCC')
  })

  test('blocks after a question and unblocks', async ({ page }) => {
    await open(page, 'K7QM4XHT9RDP')
    await toggle(page, 'Bruno').click()

    await card(page, 'Bruno').getByRole('button', { name: 'Sperren', exact: true }).click()
    await page
      .getByRole('alertdialog', { name: 'Bruno sperren?', exact: true })
      .getByRole('button', { name: 'Sperren', exact: true })
      .click()
    await expect(user(page, 'Bruno').getByText('Gesperrt', { exact: true })).toBeVisible()
    await expect(
      card(page, 'Bruno').getByRole('button', { name: 'Neuer Code', exact: true }),
    ).toHaveCount(0)

    await card(page, 'Bruno').getByRole('button', { name: 'Entsperren', exact: true }).click()
    await expect(user(page, 'Bruno').getByText('Gesperrt', { exact: true })).toHaveCount(0)
    await expect(
      card(page, 'Bruno').getByRole('button', { name: 'Neuer Code', exact: true }),
    ).toBeVisible()
  })

  test('renames with "Speichern"', async ({ page }) => {
    await open(page, 'K7QM4XHT9RDP')
    await toggle(page, 'Bruno').click()

    await card(page, 'Bruno').getByLabel('Name', { exact: true }).fill('Brunhild')
    await card(page, 'Bruno').getByRole('button', { name: 'Speichern', exact: true }).click()

    await expect(user(page, 'Brunhild')).toBeVisible()
    await expect(user(page, 'Bruno')).toHaveCount(0)
  })

  test('leaves an admin without a role to choose, and gives the superadmin the role of everybody but their own', async ({
    page,
  }) => {
    await open(page, 'K7QM4XHT9RDP')
    await expect(toggle(page, 'Chef')).toHaveCount(0)
    await toggle(page, 'Bruno').click()
    await expect(card(page, 'Bruno').getByLabel('Rolle', { exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Verwaltung', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Abmelden', exact: true }).click()

    await signIn(page, 'S4PA2DM1N8QX')
    await page.getByRole('button', { name: 'Verwaltung', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Nutzer', exact: true }).click()
    await expect(toggle(page, 'Ada')).toHaveCount(0)
    await toggle(page, 'Bruno').click()
    await card(page, 'Bruno').getByLabel('Rolle', { exact: true }).selectOption('admin')
    await card(page, 'Bruno').getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(user(page, 'Bruno').getByText('Admin', { exact: true })).toBeVisible()
  })

  test('puts a user into another group, and a new user into the group V29 unless another is chosen', async ({
    page,
  }) => {
    await open(page, 'K7QM4XHT9RDP')
    await toggle(page, 'Bruno').click()
    await expect(card(page, 'Bruno').getByLabel('Gruppe', { exact: true })).toHaveValue(/a2$/)
    await card(page, 'Bruno').getByLabel('Gruppe', { exact: true }).selectOption({ label: 'V29' })
    await card(page, 'Bruno').getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(card(page, 'Bruno')).toHaveCount(0)
    await toggle(page, 'Bruno').click()
    await expect(card(page, 'Bruno').getByLabel('Gruppe', { exact: true })).toHaveValue(/a1$/)

    await page.getByRole('button', { name: 'Nutzer hinzufügen', exact: true }).click()
    const form = page.getByRole('region', { name: 'Nutzer hinzufügen', exact: true })
    await expect(form.getByLabel('Gruppe', { exact: true })).toHaveValue(/a1$/)
    await form.getByLabel('Gruppe', { exact: true }).selectOption({ label: 'Sägewerk' })
    await form.getByLabel('Name', { exact: true }).fill('Eva')
    await form.getByRole('button', { name: 'Anlegen', exact: true }).click()
    await expect(card(page, 'Eva').getByLabel('Gruppe', { exact: true })).toHaveValue(/a2$/)
  })

  for (const width of [1000, 390]) {
    test(`stays free of sideways scrolling at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await open(page, 'S4PA2DM1N8QX')
      await toggle(page, 'Bruno').click()
      await expect(card(page, 'Bruno')).toBeVisible()
      expect(await overflowWidth(page)).toBe(0)
    })
  }
})
