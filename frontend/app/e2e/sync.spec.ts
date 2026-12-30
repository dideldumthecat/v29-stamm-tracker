import { test, expect } from '@playwright/test'

import { writesDone, SIGNED_OUT } from './helpers'

// Production browsers get no form at all (unit test); the fake API keeps it for these tests.
test('start page in the browser asks to install the app first', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(SIGNED_OUT)
  await page.reload()
  await expect(page.getByRole('link', { name: 'Hier entlang' })).toBeVisible()
  await expect(page.getByText('Bitte zuerst die App installieren')).toBeVisible()
  await expect(page.getByText('Stand der Daten:')).toHaveCount(0)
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

test('the service worker leaves the administration to the server', async ({ request }) => {
  const worker = await (await request.get('/sw.js')).text()
  expect(worker).toContain(String.raw`/^\/admin(\/|$)/`)
  expect(worker).toContain(String.raw`/^\/insights(\/|$)/`)
})
