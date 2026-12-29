import { test, expect } from '@playwright/test'

import { splitIntoBeams, writesDone, openStem, syncLink } from './helpers'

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
