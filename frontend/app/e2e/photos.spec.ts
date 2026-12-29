import { test, expect, type Locator, type Page } from '@playwright/test'

import { openStem, syncLink } from './helpers'

// Photos: the "file chooser" stands in for the system camera.
const PHOTO = 'e2e/fixtures/photo.jpg'

async function takePhoto(page: Page) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Foto aufnehmen', exact: true }).click()
  await (await chooser).setFiles(PHOTO)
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
