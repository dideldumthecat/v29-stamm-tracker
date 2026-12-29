import { test, expect, type Locator, type Page } from '@playwright/test'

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

// "Gesägt" and the answer "Mehrere Balken" in its dialog: one way to beams; puts A and B into the draft.
async function splitIntoBeams(page: Page) {
  await page.getByRole('button', { name: 'Gesägt', exact: true }).click()
  await page.getByRole('button', { name: 'Ja, mehrere Balken', exact: true }).click()
}

// Flow: create a stem, record inheritable values, split it, see them inherited, override the one a beam may hold itself.
test('beam inherits a stem value and can override it', async ({ page }) => {
  await page.goto('/')
  for (const digit of '1777') {
    await page.getByRole('button', { name: digit, exact: true }).click()
  }
  await page.getByRole('button', { name: /öffnen/i }).click()

  const holzart = page.getByLabel('Holzart')
  await holzart.selectOption({ label: 'Traubeneiche' })
  await page.locator('input[type="date"]').fill('2026-09-08')
  await page.getByRole('button', { name: 'Stamm anlegen & schließen', exact: true }).click()
  // Saving closes the stem: back on the start screen, the toast is still visible.
  await expect(page.getByText('Stamm 01777 gespeichert')).toBeVisible()
  await expect(page.locator('h1')).toHaveText('V29 Stamm-Tracker')
  for (const digit of '1777') {
    await page.getByRole('button', { name: digit, exact: true }).click()
  }
  await page.getByRole('button', { name: /öffnen/i }).click()
  await expect(page.getByText('Traubeneiche')).toBeVisible()

  // The beams only join the draft; saving creates them and stays on the stem, where they are listed.
  await splitIntoBeams(page)
  await expect(page.getByText('nicht gespeichert')).toHaveCount(2)
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(page.locator('a[href="/timber-item/1777-A"]')).toBeVisible()
  await expect(page.locator('h1')).toContainText('STAMM')
  await page.locator('a[href="/timber-item/1777-A"]').click()
  await expect(page.locator('h1')).toContainText('BALKEN')
  await expect(page.locator('h1')).toContainText('01777-A')
  const holzartField = page.locator('section', { hasText: 'Holzart' })
  await expect(holzartField).toContainText('Traubeneiche')
  await expect(holzartField).toContainText('Vom Stamm geerbt')
  // Holzart belongs to the stem: shown, not overridable. Lieferdatum is for stems and beams.
  await expect(page.getByRole('button', { name: 'Holzart ändern', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Lieferdatum ändern', exact: true }).click()
  await page.locator('input[type="date"]').fill('2026-09-10')
  await page.getByRole('button', { name: 'Speichern & schließen', exact: true }).click()

  // Saving closes the beam: back on its stem, which lists the beam and is read-only now.
  await expect(page.getByText('Balken 01777-A gespeichert')).toBeVisible()
  await expect(page.locator('h1')).toContainText('STAMM')
  await expect(page.getByRole('link', { name: /01777-A/ })).toContainText('10.09.2026')
  await expect(page.getByText('Aufgeteilter Stamm')).toBeVisible()
  // Holzart belongs to the stem alone and stays open; Lieferdatum is recorded on the beams now.
  await expect(page.getByRole('button', { name: 'Holzart ändern', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Lieferdatum ändern', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Speichern/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Zurück zum Start', exact: true }).click()
  await expect(page.locator('h1')).toHaveText('V29 Stamm-Tracker')
})

test('beam letters run to Z, are reused after removal, and stop after 26', async ({ page }) => {
  // 27 clicks, each re-checked for stability: about 17 s on WebKit normally, over the 30 s limit when the machine is busy.
  test.slow()
  await page.goto('/timber-item/1888')
  await splitIntoBeams(page)
  // A draft beam goes without a question.
  await page.getByRole('button', { name: 'Balken 1888-A entfernen', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Balken 1888-A entfernen', exact: true }),
  ).toHaveCount(0)

  // B is there; A and C to Y follow.
  for (let count = 0; count < 24; count++) {
    await page.getByRole('button', { name: /^Balken \d+-[A-Z] hinzufügen$/ }).click()
  }
  await page.getByRole('button', { name: 'Balken 01888-Z hinzufügen', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Balken hinzufügen', exact: true })).toBeDisabled()
  await expect(page.getByText('Höchstens 26 Balken je Stamm')).toBeVisible()
})

// Flow "Nicht aufgeteilt": the sawn stem is its own beam, so the beam attributes are recorded on it.
test('"Gesägt" asks in a dialog whether the stem was split; "Nicht aufgeteilt" records beam attributes on the stem', async ({
  page,
}) => {
  await page.goto('/timber-item/1446')
  await expect(page.getByText('Sortierklasse')).toHaveCount(0)
  const sawn = page.getByRole('button', { name: 'Gesägt', exact: true })
  await sawn.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Stamm aufgeteilt?')
  // A tap next to the dialog does not close it.
  await page.mouse.click(20, 20)
  await expect(dialog).toBeVisible()
  // "Abbrechen" takes the tick back.
  await dialog.getByRole('button', { name: 'Abbrechen', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(sawn).toHaveAttribute('aria-pressed', 'false')

  await sawn.click()
  await dialog.getByRole('button', { name: 'Nein, nicht aufgeteilt', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(sawn).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Nein, nicht aufgeteilt')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Balken A und B hinzufügen', exact: true }),
  ).toBeVisible()
  await page.getByLabel('Sortierklasse').selectOption({ label: 'A' })
  await page.getByRole('button', { name: 'Stamm anlegen & schließen', exact: true }).click()
  await expect(page.getByText('Stamm 01446 gespeichert')).toBeVisible()

  // Opened again: no dialog, the stem counts as not split.
  await openStem(page, '1446')
  await expect(
    page.getByRole('button', { name: 'Sortierklasse ändern', exact: true }),
  ).toBeVisible()
  await expect(dialog).toHaveCount(0)
})

// Flow "Mehrere Balken": stem values and the beams are saved together; the beams inherit; the app stays on the stem.
test('"Mehrere Balken" locks the stem and saves it with the beams A and B; the beams inherit', async ({
  page,
}) => {
  await page.goto('/timber-item/1444')
  await splitIntoBeams(page)
  await expect(page.getByText('nicht gespeichert')).toHaveCount(2)
  // Locked from the answer on: left are the attributes of the stem alone, "Gesägt" and the notes.
  await expect(page.getByText('Aufgeteilter Stamm')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Fotos', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Foto aufnehmen', exact: true })).toHaveCount(0)
  await expect(page.locator('input[type="date"]')).toHaveCount(0)
  await expect(page.locator('textarea')).toHaveCount(1)
  await page.getByLabel('Holzart').selectOption({ label: 'Traubeneiche' })

  // Unticking "Gesägt" asks, because it drops the draft beams.
  await page.getByRole('button', { name: 'Gesägt', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Balken verwerfen?')
  await expect(page.getByRole('dialog')).toContainText('01444-A, 01444-B')
  await page.getByRole('button', { name: 'Abbrechen', exact: true }).click()
  await expect(page.getByText('nicht gespeichert')).toHaveCount(2)

  await page.getByRole('button', { name: 'Stamm anlegen', exact: true }).click()

  await expect(page.getByText('Stamm 01444 gespeichert')).toBeVisible()
  await expect(page.locator('h1')).toContainText('STAMM')
  await expect(page.locator('a[href="/timber-item/1444-A"]')).toBeVisible()
  await expect(page.locator('a[href="/timber-item/1444-B"]')).toBeVisible()

  await page.locator('a[href="/timber-item/1444-B"]').click()
  const gesaegt = page.locator('section', { hasText: 'Gesägt' })
  await expect(gesaegt).toContainText('Vom Stamm geerbt')
  const holzart = page.locator('section', { hasText: 'Holzart' })
  await expect(holzart).toContainText('Traubeneiche')
  await expect(holzart).toContainText('Vom Stamm geerbt')

  // Sent in one go: stem and beams, 1 + 1 + 1 entries.
  await writesDone(page)
  await page.goto('/sync')
  await expect(page.locator('h1')).toHaveText('Synchronisierung (5)')
  await page.getByRole('button', { name: 'Jetzt synchronisieren', exact: true }).click()
  await expect(page.getByText('5 Einträge übertragen')).toBeVisible()
})

// Flow: remove a synced beam, sync, and the next new beam takes its letter again.
// The fake API forgets what it was sent, except voids: the fixture's stem 789 has the synced beams A and B.
test('removes a synced beam, the sync sends the removal, and its letter is free again', async ({
  page,
}) => {
  await page.goto('/timber-item/789')
  await page.getByRole('button', { name: 'Balken 789-B entfernen', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('auch auf dem Server entfernt')
  await page.getByRole('button', { name: 'Balken entfernen', exact: true }).click()
  await expect(page.locator('a[href="/timber-item/789-B"]')).toHaveCount(0)

  await writesDone(page)
  await page.goto('/sync')
  await expect(page.getByText('Balken 00789-B entfernen')).toBeVisible()
  await page.getByRole('button', { name: 'Jetzt synchronisieren', exact: true }).click()
  await expect(page.getByText('1 Eintrag übertragen')).toBeVisible()

  await writesDone(page)
  await page.goto('/timber-item/789')
  await expect(page.locator('a[href="/timber-item/789-A"]')).toBeVisible()
  await expect(page.locator('a[href="/timber-item/789-B"]')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Balken 00789-B hinzufügen', exact: true }),
  ).toBeVisible()
})

// The screen changes before the write to the device is through; a reload (`goto`) in between would lose the change.
// A write transaction queued now only starts after the earlier ones are committed, so waiting for it waits for them.
const writesDone = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('v29-stamm-tracker')
        open.onsuccess = () => {
          const tx = open.result.transaction('state', 'readwrite')
          tx.oncomplete = () => {
            open.result.close()
            resolve()
          }
          tx.objectStore('state').get('none')
        }
      }),
  )

// A new beam took the letter of the removed one: bringing the old beam back would give two beams B.
test('cannot discard the removal of a beam whose letter a new beam took', async ({ page }) => {
  await page.goto('/timber-item/789')
  await page.getByRole('button', { name: 'Balken 789-B entfernen', exact: true }).click()
  await page.getByRole('button', { name: 'Balken entfernen', exact: true }).click()
  await page.getByRole('button', { name: 'Balken 00789-B hinzufügen', exact: true }).click()
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(page.locator('a[href="/timber-item/789-B"]')).toBeVisible()

  await writesDone(page)
  await page.goto('/sync')
  await expect(page.locator('h1')).toHaveText('Synchronisierung (2)')
  // the first of the two entries in the list
  await page.getByRole('button', { name: 'Eintrag verwerfen', exact: true }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText(
    'Der Buchstabe B ist inzwischen an einen neuen Balken vergeben.',
  )
  await expect(dialog.getByRole('button')).toHaveText(['Verstanden'])
  await dialog.getByRole('button', { name: 'Verstanden', exact: true }).click()
  await expect(page.locator('h1')).toHaveText('Synchronisierung (2)')

  // Once the new beam is gone, the removal can be discarded and the old beam is back.
  await writesDone(page)
  await page.goto('/timber-item/789')
  await page.getByRole('button', { name: 'Balken 789-B entfernen', exact: true }).click()
  await page.getByRole('button', { name: 'Balken entfernen', exact: true }).click()
  await writesDone(page)
  await page.goto('/sync')
  await expect(page.locator('h1')).toHaveText('Synchronisierung (1)')
  await page.getByRole('button', { name: 'Eintrag verwerfen', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText(
    'Der Balken ist danach wieder da. Der Buchstabe B ist dann wieder belegt.',
  )
  await page.getByRole('button', { name: 'Verwerfen', exact: true }).click()
  await expect(page.getByText('Keine Änderungen auf diesem Gerät')).toBeVisible()

  await writesDone(page)
  await page.goto('/timber-item/789')
  await expect(page.locator('a[href="/timber-item/789-B"]')).toBeVisible()
})

// A split stem stays locked, but new beams can still be added and saved.
test('saves a further beam on a split stem; it is queued and removing it asks', async ({
  page,
}) => {
  await page.goto('/timber-item/789')
  await expect(page.getByRole('button', { name: 'Zurück zum Start', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Balken 00789-C hinzufügen', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Zurück zum Start', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(page.getByText('Stamm 00789 gespeichert')).toBeVisible()
  await expect(page.locator('a[href="/timber-item/789-C"]')).toBeVisible()

  await writesDone(page)
  await page.goto('/sync')
  await expect(page.locator('h1')).toHaveText('Synchronisierung (1)')
  await expect(page.getByText('Balken angelegt: 00789-C')).toBeVisible()

  await page.goto('/timber-item/789')
  await page.getByRole('button', { name: 'Balken 789-C entfernen', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Balken 00789-C entfernen?')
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

const SIGNED_OUT = () => localStorage.setItem('fake-api', 'signed-out')

// Production browsers get no form at all (unit test); the fake API keeps it for these tests.
test('start page in the browser asks to install the app first', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(SIGNED_OUT)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Willkommen', exact: true })).toBeVisible()
  await expect(page.getByText('Bitte zuerst die App installieren')).toBeVisible()
})

test('signs in with a typed code', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(SIGNED_OUT)
  await page.reload()
  await expect(page.getByRole('button', { name: '1', exact: true })).toHaveCount(0)
  const field = page.getByLabel('Einladungscode')
  await field.pressSequentially('k7qm4xht9rdpxx')
  await expect(field).toHaveValue('K7QM-4XHT-9RDP')
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  await expect(page.locator('header').getByText('Alex Beispiel', { exact: true })).toBeVisible()
  await expect(page.getByText('Stand der Daten:')).toBeVisible()
  await expect(page.getByRole('button', { name: '1', exact: true })).toBeVisible()
})

test('a 401 on sync keeps the queue and syncs after signing in again', async ({ page }) => {
  await page.goto('/timber-item/1555')
  await page.getByLabel('Holzart').selectOption({ label: 'Traubeneiche' })
  await page.getByRole('button', { name: 'Stamm anlegen & schließen', exact: true }).click()
  await page.evaluate(SIGNED_OUT)

  await writesDone(page)
  await page.goto('/sync')
  await page.getByRole('button', { name: 'Jetzt synchronisieren', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('nicht (mehr) angemeldet')
  await expect(page.getByRole('alert')).toContainText('2 Einträge bleiben')
  // The queue survives a reload, not just the open page.
  await page.reload()
  await expect(page.locator('h1')).toHaveText('Synchronisierung (2)')
  await page.getByRole('button', { name: 'Jetzt synchronisieren', exact: true }).click()

  await page.getByLabel('Einladungscode').fill('K7QM-4XHT-9RDP')
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  await expect(page.getByText('2 Einträge übertragen')).toBeVisible()
})

test('sync without pending changes offers to refresh the data', async ({ page }) => {
  await page.goto('/sync')
  await expect(
    page.getByRole('heading', { name: 'Keine Änderungen auf diesem Gerät', exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Daten aktualisieren', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Synchronisiert', exact: true })).toBeVisible()
})

// Flow: an unsynced stem is discarded on the sync screen; cancelling the confirmation keeps it.
test('discards a new stem on the sync screen after confirming', async ({ page }) => {
  await page.goto('/timber-item/1666')
  await page.getByRole('button', { name: 'Stamm anlegen & schließen', exact: true }).click()
  await expect(page.getByText('Stamm 01666 gespeichert')).toBeVisible()

  await writesDone(page)
  await page.goto('/sync')
  await expect(page.locator('h1')).toHaveText('Synchronisierung (1)')
  await page.getByRole('button', { name: 'Eintrag verwerfen', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Stamm 01666 mit allen Angaben verwerfen?')
  await page.getByRole('button', { name: 'Abbrechen', exact: true }).click()
  await expect(page.locator('h1')).toHaveText('Synchronisierung (1)')

  await page.getByRole('button', { name: 'Eintrag verwerfen', exact: true }).click()
  await page.getByRole('button', { name: 'Verwerfen', exact: true }).click()
  await expect(page.locator('h1')).toHaveText('Synchronisierung')
  await expect(
    page.getByRole('heading', { name: 'Keine Änderungen auf diesem Gerät', exact: true }),
  ).toBeVisible()
})

// The automatic update downloads only: pending entries stay on the device for the sync button.
test('opening the app refreshes the data without tapping and keeps pending entries', async ({
  page,
}) => {
  await page.goto('/')
  // A fresh device never synced; the start-up download stamps the time.
  await expect(page.getByText('Stand der Daten:')).not.toContainText('noch nie')

  await page.goto('/timber-item/1888')
  await page.getByLabel('Holzart').selectOption({ label: 'Traubeneiche' })
  await page.getByRole('button', { name: 'Stamm anlegen & schließen', exact: true }).click()
  await expect(
    page.getByRole('link', { name: 'Synchronisieren, 2 offene Einträge', exact: true }),
  ).toBeVisible()

  await writesDone(page)
  await page.reload()
  await expect(page.getByText('Stand der Daten:')).not.toContainText('noch nie')
  await expect(
    page.getByRole('link', { name: 'Synchronisieren, 2 offene Einträge', exact: true }),
  ).toBeVisible()
})

// iOS cannot lock the orientation, so landscape on a phone shows an overlay over the (still mounted) app.
test('landscape phone shows the rotate hint and keeps the entry', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '7', exact: true }).click()
  const hint = page.getByText('Bitte das Handy hochkant halten.')
  await expect(hint).toBeHidden()

  await page.setViewportSize({ width: 844, height: 390 })
  await expect(hint).toBeVisible()
  // The overlay covers the whole viewport: whatever is hit at its centre belongs to the overlay, not to the keypad.
  // (A trial click with a short timeout used to check this and failed when the machine was busy.)
  await expect
    .poll(() =>
      hint.evaluate((el) =>
        el.closest('.fixed')!.contains(document.elementFromPoint(innerWidth / 2, innerHeight / 2)),
      ),
    )
    .toBe(true)

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(hint).toBeHidden()
  await expect(page.getByText('Stammnummer: 7')).toBeAttached()
})

test('landscape tablet shows no rotate hint', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/')
  await expect(page.locator('h1')).toBeVisible()
  await expect(page.getByText('Bitte das Handy hochkant halten.')).toBeHidden()
})

// Photos: the "file chooser" stands in for the system camera.
const PHOTO = 'e2e/fixtures/photo.jpg'

async function takePhoto(page: Page) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Foto aufnehmen', exact: true }).click()
  await (await chooser).setFiles(PHOTO)
}

// In-app navigation: no reload, so the tests do not depend on the device storage (see the reload test).
async function openStem(page: Page, digits: string) {
  for (const digit of digits) {
    await page.getByRole('button', { name: digit, exact: true }).click()
  }
  await page.getByRole('button', { name: /öffnen/i }).click()
}

// The tile shows up before the write to the device is through; leaving the page earlier would lose the photo.
async function photoStored(page: Page, count: number) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const open = indexedDB.open('v29-stamm-tracker')
            open.onsuccess = () => {
              const request = open.result.transaction('photos').objectStore('photos').count()
              request.onsuccess = () => {
                open.result.close()
                resolve(request.result)
              }
            }
          }),
      ),
    )
    .toBe(count)
}

const preview = (page: Page) => page.getByAltText('Foto, noch nicht hochgeladen')

// Photos are part of the draft: nothing is stored until "Speichern & schließen".
const saveDraft = (page: Page) => page.getByRole('button', { name: /& schließen$/ }).click()
const close = (page: Page) => page.getByRole('button', { name: 'Schließen', exact: true }).click()
const syncLink = (page: Page, count: number) =>
  page.getByRole('link', { name: `Synchronisieren, ${count} offene Einträge` })

test('a photo on an unknown stem creates nothing when discarded', async ({ page }) => {
  await page.goto('/timber-item/1444')
  await expect(page.getByText('Noch nicht erfasst')).toBeVisible()
  await takePhoto(page)
  await expect(preview(page)).toHaveCount(1)
  // The wide first-photo button is replaced by the tile grid; the stem does not exist yet.
  await expect(page.getByRole('button', { name: 'Foto aufnehmen', exact: true })).toHaveCount(1)
  await expect(page.getByText('Noch nicht erfasst')).toBeVisible()

  await close(page)
  await expect(page.getByRole('dialog')).toContainText('Noch nicht gespeichert für Stamm')
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveText(['1 Foto'])
  await page.getByRole('button', { name: 'Verwerfen', exact: true }).click()
  await expect(page.locator('h1')).toHaveText('V29 Stamm-Tracker')
  await expect(syncLink(page, 0)).toBeVisible()

  await openStem(page, '1444')
  await expect(page.getByText('Noch nicht erfasst')).toBeVisible()
  await expect(preview(page)).toHaveCount(0)
})

test('a photo on an unknown stem is stored with the stem and survives a reload', async ({
  page,
  browserName,
}) => {
  await page.goto('/timber-item/1444')
  await takePhoto(page)
  await page.getByLabel('Holzart').selectOption({ label: 'Traubeneiche' })
  await saveDraft(page)
  await expect(page.locator('h1')).toHaveText('V29 Stamm-Tracker')
  // Stem, Holzart and photo.
  await expect(syncLink(page, 3)).toBeVisible()

  // Playwright's WebKit runs without a disk profile and cannot store Blobs in IndexedDB: check that on a real iPhone.
  // eslint-disable-next-line playwright/no-skipped-test
  test.skip(browserName === 'webkit', 'WebKit in Playwright cannot store Blobs in IndexedDB')
  await photoStored(page, 1)
  await page.reload()
  await openStem(page, '1444')
  await expect(preview(page)).toHaveCount(1)
  await expect(page.getByText('Bereits erfasst')).toBeVisible()
})

test('leaving an existing stem with a photo asks first; "Weiter bearbeiten" keeps it, "Verwerfen" drops it', async ({
  page,
}) => {
  await page.goto('/timber-item/123')
  await takePhoto(page)
  await expect(preview(page)).toHaveCount(1)

  await close(page)
  await expect(page.getByRole('dialog')).toContainText('Noch nicht gespeichert für Stamm')
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveText(['1 Foto'])
  await page.getByRole('button', { name: 'Weiter bearbeiten', exact: true }).click()
  await expect(preview(page)).toHaveCount(1)

  await close(page)
  await page.getByRole('button', { name: 'Verwerfen', exact: true }).click()
  await expect(syncLink(page, 0)).toBeVisible()
  await openStem(page, '123')
  await expect(preview(page)).toHaveCount(0)
})

test('a photo and a field change are saved together and survive a reload', async ({
  page,
  browserName,
}) => {
  await page.goto('/timber-item/456')
  await takePhoto(page)
  await page.getByLabel('Holzart').selectOption({ label: 'Traubeneiche' })
  await close(page)
  await expect(page.getByRole('dialog')).toContainText('Änderungen verwerfen?')
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveText([
    'Holzart: Traubeneiche',
    '1 Foto',
  ])
  await page.getByRole('button', { name: 'Weiter bearbeiten', exact: true }).click()

  await saveDraft(page)
  await expect(syncLink(page, 2)).toBeVisible()

  // eslint-disable-next-line playwright/no-skipped-test
  test.skip(browserName === 'webkit', 'WebKit in Playwright cannot store Blobs in IndexedDB')
  await photoStored(page, 1)
  await page.reload()
  await openStem(page, '456')
  await expect(preview(page)).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Holzart ändern', exact: true })).toBeVisible()
})

test('removing a draft photo asks first', async ({ page }) => {
  await page.goto('/timber-item/123')
  await takePhoto(page)
  await expect(preview(page)).toHaveCount(1)

  await page.getByRole('button', { name: 'Foto entfernen', exact: true }).click()
  await page.getByRole('button', { name: 'Abbrechen', exact: true }).click()
  await expect(preview(page)).toHaveCount(1)

  await page.getByRole('button', { name: 'Foto entfernen', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Foto entfernen', exact: true })
    .click()
  await expect(preview(page)).toHaveCount(0)
})

test('removing a saved, not yet uploaded photo asks first', async ({ page }) => {
  await page.goto('/timber-item/123')
  await takePhoto(page)
  await saveDraft(page)
  await openStem(page, '123')
  await expect(preview(page)).toHaveCount(1)

  await page.getByRole('button', { name: 'Foto entfernen', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Foto entfernen', exact: true })
    .click()
  await expect(preview(page)).toHaveCount(0)
  await close(page)
  await expect(syncLink(page, 0)).toBeVisible()
})

test('the photo section switches layout with the first photo and fits a narrow phone', async ({
  page,
}) => {
  await page.goto('/timber-item/123')
  const camera = page.getByRole('button', { name: 'Foto aufnehmen', exact: true })
  const gallery = page.getByRole('button', { name: 'Aus Galerie', exact: true })
  const stack = page.getByRole('img', { name: '1 Foto hochgeladen', exact: true })
  // the layout is the point here: the cell around the stack has no name of its own
  const cell = stack.locator('..')
  const box = async (locator: Locator) => (await locator.boundingBox())!

  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 640 })
    // Stem 123 holds one uploaded photo: stack and both buttons in one row.
    await expect(page.getByRole('heading', { name: 'Fotos (1)', exact: true })).toBeVisible()
    const [cellBox, front, buttons] = [await box(cell), await box(stack), await box(camera)]
    // The whole stack stays inside its cell: gap to the buttons is the grid gap (8px), edges are flush.
    expect(buttons.x - (cellBox.x + cellBox.width)).toBeCloseTo(8, 0)
    expect(cellBox.y).toBeCloseTo(buttons.y, 0)
    expect(front.y + front.height).toBeCloseTo(buttons.y + buttons.height, 0)
    expect(front.x).toBeCloseTo(cellBox.x, 0)
    const outlines = await cell
      .locator('span')
      .evaluateAll((spans) => spans.map((span) => span.getBoundingClientRect().toJSON()))
    for (const outline of outlines) {
      expect(outline.right).toBeLessThanOrEqual(cellBox.x + cellBox.width + 0.5)
      expect(outline.top).toBeGreaterThanOrEqual(cellBox.y - 0.5)
    }
    for (const button of [camera, gallery]) {
      expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
  }

  await takePhoto(page)
  await expect(page.getByRole('heading', { name: 'Fotos (2)', exact: true })).toBeVisible()
  // Now the buttons sit below the stack and the preview, which line up on both edges.
  const [cellBox, front, previewBox, buttons] = [
    await box(cell),
    await box(stack),
    await box(preview(page)),
    await box(camera),
  ]
  expect(buttons.y).toBeGreaterThan(cellBox.y + cellBox.height)
  expect(cellBox.y).toBeCloseTo(previewBox.y, 0)
  expect(cellBox.height).toBeCloseTo(previewBox.height, 0)
  expect(front.y + front.height).toBeCloseTo(previewBox.y + previewBox.height, 0)
})

test('uploads photos after the data and leaves the count tile', async ({ page }) => {
  await page.goto('/timber-item/123')
  // Stem 123 holds one uploaded photo already: a grey tile with the count.
  const count = page.getByRole('img', { name: '1 Foto hochgeladen', exact: true })
  await expect(count).toHaveText('1')
  await takePhoto(page)
  await expect(preview(page)).toHaveCount(1)
  await expect(count).toHaveText('1')
  await saveDraft(page)

  await syncLink(page, 1).click()
  await expect(page.locator('h1')).toHaveText('Synchronisierung (1)')
  await expect(page.getByText(/^Foto \(\d+ KB\)$/)).toBeVisible()
  await expect(page.getByText(/^1 Foto · \d+ KB$/)).toBeVisible()
  await page.getByRole('button', { name: 'Jetzt synchronisieren', exact: true }).click()
  await expect(page.getByRole('progressbar')).toBeVisible()
  await expect(page.getByText('Foto 1 von 1')).toBeVisible()
  await expect(page.getByText('1 Foto hochgeladen, aktueller Stand geladen.')).toBeVisible()

  await page.getByRole('button', { name: 'Zurück zum Start', exact: true }).click()
  await openStem(page, '123')
  await expect(preview(page)).toHaveCount(0)
  await expect(count).toHaveText('1')
})

// The fake upload hangs until the sync is stopped, so the stop can never come too late.
const HOLD_PHOTOS = () => localStorage.setItem('fake-api-hold-photos', '1')
const RELEASE_PHOTOS = () => localStorage.removeItem('fake-api-hold-photos')

test('stopping the photos keeps them; the next sync uploads them', async ({ page }) => {
  await page.goto('/timber-item/123')
  await page.evaluate(HOLD_PHOTOS)
  await takePhoto(page)
  await takePhoto(page)
  await expect(preview(page)).toHaveCount(2)
  await saveDraft(page)

  await syncLink(page, 2).click()
  await page.getByRole('button', { name: 'Jetzt synchronisieren', exact: true }).click()
  await expect(page.getByText('Foto 1 von 2')).toBeVisible()
  await page.getByRole('button', { name: 'Synchronisierung anhalten', exact: true }).click()
  await expect(page.getByRole('status')).toContainText(
    'Angehalten. 2 Fotos bleiben auf diesem Gerät.',
  )
  await expect(page.locator('h1')).toHaveText('Synchronisierung (2)')

  await page.evaluate(RELEASE_PHOTOS)
  await page.getByRole('button', { name: 'Jetzt synchronisieren', exact: true }).click()
  await expect(page.getByText('Angehalten.')).toBeHidden()
  await expect(page.getByText('2 Fotos hochgeladen, aktueller Stand geladen.')).toBeVisible()
})

test('a sync started on an earlier visit of the sync page can be stopped after coming back', async ({
  page,
}) => {
  await page.goto('/timber-item/123')
  await page.evaluate(HOLD_PHOTOS)
  await takePhoto(page)
  await takePhoto(page)
  await saveDraft(page)

  await syncLink(page, 2).click()
  await page.getByRole('button', { name: 'Jetzt synchronisieren', exact: true }).click()
  await expect(page.getByText('Foto 1 von 2')).toBeVisible()
  await page.getByRole('button', { name: 'Schließen', exact: true }).click()
  // The sync runs on: the button says so.
  await page
    .getByRole('link', { name: 'Synchronisierung läuft, 2 offene Einträge', exact: true })
    .click()
  await expect(page.getByText('Foto 1 von 2')).toBeVisible()
  await page.getByRole('button', { name: 'Synchronisierung anhalten', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Angehalten.')
  await expect(
    page.getByRole('button', { name: 'Jetzt synchronisieren', exact: true }),
  ).toBeVisible()
})

// Photos from the library: the same chooser, several files at once.
async function pickPhotos(page: Page, files: string[]) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Aus Galerie', exact: true }).click()
  await (await chooser).setFiles(files)
}

test('three photos from the library stay in the draft until saving, then upload like captured ones', async ({
  page,
}) => {
  await page.goto('/timber-item/123')
  await pickPhotos(page, [PHOTO, 'e2e/fixtures/photo-2.jpg', PHOTO])
  await expect(preview(page)).toHaveCount(3)
  await close(page)
  await expect(page.getByRole('dialog')).toContainText('Änderungen verwerfen?')
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveText(['3 Fotos'])
  await page.getByRole('button', { name: 'Weiter bearbeiten', exact: true }).click()
  await saveDraft(page)

  await syncLink(page, 3).click()
  await page.getByRole('button', { name: 'Jetzt synchronisieren', exact: true }).click()
  await expect(page.getByText('3 Fotos hochgeladen, aktueller Stand geladen.')).toBeVisible()

  await page.getByRole('button', { name: 'Zurück zum Start', exact: true }).click()
  await openStem(page, '123')
  await expect(preview(page)).toHaveCount(0)
  await expect(page.getByRole('img', { name: '1 Foto hochgeladen', exact: true })).toHaveText('1')
})

// photo-2.jpg carries the capture time 2026:11:13 09:15:42 in its EXIF data (taken as the time on the device, whatever its time zone).
// The time travels with the photo (`taken_at` of the stored photo, uploaded as it is); the camera photo is taken now.
test('a photo from the library keeps its capture time, a camera photo is taken now', async ({
  page,
  browserName,
}) => {
  // eslint-disable-next-line playwright/no-skipped-test
  test.skip(browserName === 'webkit', 'WebKit in Playwright cannot store Blobs in IndexedDB')
  await page.goto('/timber-item/123')
  const before = Date.now()
  await pickPhotos(page, ['e2e/fixtures/photo-2.jpg'])
  await expect(preview(page)).toHaveCount(1)
  await takePhoto(page)
  await expect(preview(page)).toHaveCount(2)
  await saveDraft(page)
  await photoStored(page, 2)

  const times = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const open = indexedDB.open('v29-stamm-tracker')
        open.onsuccess = () => {
          const request = open.result.transaction('photos').objectStore('photos').getAll()
          request.onsuccess = () => {
            open.result.close()
            resolve(request.result.map((photo: { taken_at: string }) => photo.taken_at))
          }
        }
      }),
  )
  const local = (iso: string) => new Date(iso)
  const library = times.find(
    (time) =>
      local(time).getFullYear() === 2026 &&
      local(time).getMonth() === 10 &&
      local(time).getDate() === 13,
  )!
  expect(library).toBeDefined()
  // 09:15:42 on this device, not in UTC
  expect([
    local(library).getHours(),
    local(library).getMinutes(),
    local(library).getSeconds(),
  ]).toEqual([9, 15, 42])
  const camera = times.find((time) => time !== library)!
  expect(Date.parse(camera)).toBeGreaterThanOrEqual(before)
})

test('an unreadable file is skipped, the others join the draft of the new stem', async ({
  page,
  browserName,
}) => {
  await page.goto('/timber-item/1445')
  await expect(page.getByRole('button', { name: 'Foto aufnehmen', exact: true })).toBeVisible()
  await pickPhotos(page, [PHOTO, 'e2e/fixtures/broken.jpg', 'e2e/fixtures/photo-2.jpg'])
  await expect(preview(page)).toHaveCount(2)
  await expect(page.getByText('1 Foto konnte nicht gelesen werden')).toBeVisible()

  await saveDraft(page)
  // eslint-disable-next-line playwright/no-skipped-test
  test.skip(browserName === 'webkit', 'WebKit in Playwright cannot store Blobs in IndexedDB')
  await photoStored(page, 2)
  await page.reload()
  await openStem(page, '1445')
  await expect(preview(page)).toHaveCount(2)
})

test('a split stem offers neither camera nor library', async ({ page }) => {
  await page.goto('/timber-item/789')
  await expect(page.getByText('Aufgeteilter Stamm')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Foto aufnehmen', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Aus Galerie', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Fotos', exact: true })).toHaveCount(0)
})

// Open on a stem with saved beams: the notes and what only stems take (Lagerplatz), and the server takes both.
// Lieferdatum is also for beams: its value stays without pencil.
test('a split stem still takes a note and a stem attribute, and the sync sends them', async ({
  page,
}) => {
  await page.goto('/timber-item/789')
  await expect(page.getByRole('button', { name: 'Holzart ändern', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Lieferdatum ändern', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Gesägt ändern', exact: true })).toHaveCount(0)
  await page.getByLabel('Lagerplatz').selectOption({ index: 1 })
  await page.locator('textarea').fill('Kern faul')
  await page.getByRole('button', { name: 'Speichern & schließen', exact: true }).click()
  await expect(page.getByText('Stamm 00789 gespeichert')).toBeVisible()
  await syncLink(page, 2).click()
  await page.getByRole('button', { name: 'Jetzt synchronisieren', exact: true }).click()
  await expect(page.getByText('2 Einträge übertragen')).toBeVisible()
})

// Nobody taps anything for the report: the failed sync is enough.
test('a failed request is reported to the server by itself', async ({ page }) => {
  await page.goto('/sync')
  // Only once the app runs: signed out before its start, it would have no user and never send a report.
  const refresh = page.getByRole('button', { name: 'Daten aktualisieren', exact: true })
  await expect(refresh).toBeVisible()
  await page.evaluate(SIGNED_OUT)
  await refresh.click()
  await expect(page.getByRole('alert')).toContainText('nicht (mehr) angemeldet')

  const reported = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('fake-api-diagnostics') ?? '[]'))
  await expect
    .poll(async () => (await reported()).map((entry: { message: string }) => entry.message))
    .toContain('GET /api/snapshot failed (401)')
  const [failure] = (await reported()).filter(
    (entry: { kind: string }) => entry.kind === 'request_failed',
  )
  expect(failure).toMatchObject({
    level: 'warning',
    context: { status: 401, route: '/sync' },
  })
})
