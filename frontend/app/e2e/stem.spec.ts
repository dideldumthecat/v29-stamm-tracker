import { test, expect, type Page } from '@playwright/test'

// Smoke test: the app shell renders
test('shows the app title', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('V29 Stamm-Tracker')
})

// Stamm screen at 375 px: iOS Safari used to let the date input overflow the page.
test('stamm screen has no horizontal scroll and equal date/choice fields', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/timber-item/85')
  const date = page.locator('input[type="date"]')
  const choice = page.getByLabel('Holzart', { exact: true })
  await expect(date).toBeVisible()

  const noOverflow = await page
    .locator('html')
    .evaluate((root) => root.scrollWidth <= root.clientWidth)
  expect(noOverflow).toBe(true)

  const [d, c] = [await date.boundingBox(), await choice.boundingBox()]
  expect(d!.width).toBeCloseTo(c!.width, 0)
  expect(d!.x).toBeCloseTo(c!.x, 0)
  expect(d!.height).toBeCloseTo(52, 0)
  expect(c!.height).toBeCloseTo(52, 0)
})

// Narrowest supported phone: both save labels stay on one line.
test('save labels fit on one line at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  for (const [path, label] of [
    ['/timber-item/42', 'Stamm anlegen & schließen'],
    ['/timber-item/123', 'Speichern & schließen'],
  ]) {
    await page.goto(path)
    const button = page.getByRole('button', { name: label })
    await expect(button).toBeVisible()
    const lines = await button.evaluate((element) => {
      const range = element.ownerDocument.createRange()
      range.selectNodeContents(element)
      return range.getClientRects().length
    })
    expect(lines).toBe(1)
  }
})

test('invalid input keeps the item open and shows the error', async ({ page }) => {
  await page.goto('/timber-item/43')
  await page.locator('input[inputmode="decimal"]').fill('34abc')
  await page.getByRole('button', { name: 'Stamm anlegen & schließen', exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.locator('h1')).toContainText('STAMM')
})

// The shared fixture has neither mid diameter, so the fake API adds them.
async function addMidDiameters(page: Page) {
  const diameter = (key: string, name: string, sort_order: number) => ({
    id: `e2e-${key}`,
    key,
    name,
    description: '',
    type: 'number',
    unit: 'cm',
    is_series: false,
    is_inheritable: false,
    applies_to: ['stem'],
    hidden_when: [],
    sort_order,
    active: true,
    options: [],
  })
  const extra = {
    attributes: [
      diameter('mid_diameter_max', 'Stammmittendurchmesser groß', 1),
      diameter('mid_diameter_min', 'Stammmittendurchmesser klein', 2),
    ],
  }
  await page.addInitScript(
    (value) => localStorage.setItem('fake-api-extra', value),
    JSON.stringify(extra),
  )
}

// The group of the user decides which attributes the app shows (`hidden_attribute_ids` of the snapshot).
test('hides the attributes the group of the user does not see, with their values', async ({
  page,
}) => {
  const holzart = '0847b35f-f94e-4f68-84c6-63426a5dcf77'
  await page.addInitScript(
    (value) => localStorage.setItem('fake-api-extra', value),
    JSON.stringify({ hidden_attribute_ids: [holzart] }),
  )

  // Stem 789 and its beam 789-A, which inherits the species: no field, no value, the other attributes stay.
  for (const tag of ['789', '789-A']) {
    await page.goto(`/timber-item/${tag}`)
    await expect(page.getByText('Lieferdatum', { exact: true })).toBeVisible()
    await expect(page.getByText('Holzart', { exact: true })).toHaveCount(0)
    await expect(page.getByText('Stieleiche')).toHaveCount(0)
  }

  // An empty stem has no field for it either; the other attributes are there.
  await page.goto('/timber-item/456')
  await expect(page.getByLabel('Lagerplatz')).toBeVisible()
  await expect(page.getByLabel('Holzart')).toHaveCount(0)
})

// Adding and removing beams belong to "Gesägt" (key "sawn"): hidden, the actions are gone.
test('a group without "Gesägt" cannot add or remove beams, but opens the existing ones', async ({
  page,
}) => {
  const sawn = '15e4afde-597d-41c4-8d96-45cc398cfd10'
  await page.addInitScript(
    (value) => localStorage.setItem('fake-api-extra', value),
    JSON.stringify({ hidden_attribute_ids: [sawn] }),
  )

  await page.goto('/timber-item/789')
  await expect(page.locator('a[href="/timber-item/789-A"]')).toBeVisible()
  await expect(page.getByRole('button', { name: /Balken .* hinzufügen/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Balken 789-. entfernen/ })).toHaveCount(0)

  await page.locator('a[href="/timber-item/789-A"]').click()
  await expect(page.locator('h1')).toContainText('BALKEN')
  await expect(page.getByRole('button', { name: 'Balken entfernen', exact: true })).toHaveCount(0)

  await page.goto('/timber-item/456')
  await expect(page.getByLabel('Lagerplatz')).toBeVisible()
  await expect(page.getByRole('button', { name: /Balken .* hinzufügen/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Gesägt', exact: true })).toHaveCount(0)
})

// The two mid diameters are saved only as a pair.
test('a mid diameter alone blocks the save until its partner is filled', async ({ page }) => {
  await addMidDiameters(page)
  await page.goto('/timber-item/43')
  await page.getByLabel('Stammmittendurchmesser groß', { exact: true }).fill('30')
  await page.getByRole('button', { name: 'Stamm anlegen & schließen', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Bitte auch diesen Durchmesser eintragen')
  await expect(page.locator('h1')).toContainText('STAMM')

  await page.getByLabel('Stammmittendurchmesser klein', { exact: true }).fill('25')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByRole('button', { name: 'Stamm anlegen & schließen', exact: true }).click()
  await expect(page.getByText('Stamm 00043 gespeichert')).toBeVisible()
})

// The diameters are measured on the round wood, so "Gesägt" and beams wait for them.
test('"Gesägt" and beams need both mid diameters first', async ({ page }) => {
  await addMidDiameters(page)
  await page.goto('/timber-item/43')
  const dialog = page.getByRole('dialog')

  await page.getByRole('button', { name: 'Gesägt', exact: true }).click()
  await expect(
    dialog.getByRole('heading', { name: 'Erst Mittendurchmesser erfassen' }),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'OK', exact: true }).click()
  await expect(page.getByLabel('Stammmittendurchmesser groß', { exact: true })).toBeFocused()
  await expect(page.getByRole('button', { name: 'Gesägt', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  )

  await page.getByLabel('Stammmittendurchmesser groß', { exact: true }).fill('30')
  await page.getByRole('button', { name: 'Balken A und B hinzufügen', exact: true }).click()
  await dialog.getByRole('button', { name: 'OK', exact: true }).click()
  await expect(page.getByLabel('Stammmittendurchmesser klein', { exact: true })).toBeFocused()

  await page.getByLabel('Stammmittendurchmesser klein', { exact: true }).fill('25')
  await page.getByRole('button', { name: 'Balken A und B hinzufügen', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Balken (2)' })).toBeVisible()
})
