import { test, expect } from '@playwright/test'

import { snapshotFixture } from '../src/__tests__/fakeSnapshot'
import { fakeApi, signIn, overflowWidth } from './helpers'

test.beforeEach(async ({ page }) => fakeApi(page))

test.describe('detail view', () => {
  test('opens from the activity with its filter and "Zurück" leads back to it', async ({
    page,
  }) => {
    await page.goto('/insights/activity?tags=104')
    await signIn(page, 'K7QM4XHT9RDP')
    await page.getByText('Details anzeigen').click()
    await page.getByRole('article').getByRole('link', { name: '00104-C', exact: true }).click()

    await expect(page).toHaveURL(/\/insights\/beams\/104-C$/)
    await expect(page.locator('h1')).toHaveText('00104-C')
    await expect(page.getByRole('link', { name: 'Aus Stamm 00104', exact: true })).toBeVisible()
    await expect(page.getByText('Vom Stamm geerbt').first()).toBeVisible()

    await page.getByRole('button', { name: 'Zurück', exact: true }).click()
    await expect(page).toHaveURL(/\/insights\/activity\?tags=104$/)
  })

  test('a pasted link has a "Zurück" link to the activity', async ({ page }) => {
    await page.goto('/insights/stems/00104')
    await signIn(page, 'K7QM4XHT9RDP')
    await expect(page.locator('h1')).toHaveText('00104')
    await page.getByRole('link', { name: 'Zurück', exact: true }).click()
    await expect(page).toHaveURL(/\/insights\/activity$/)
  })

  test('opens the gallery, zooms, moves the photo by dragging and closes it', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 900 })
    await page.goto('/insights/stems/104')
    await signIn(page, 'K7QM4XHT9RDP')
    await page.getByRole('button', { name: 'Foto vergrößern', exact: true }).click()

    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('Stamm 00104 · Foto 1 von 2')
    await expect(dialog.getByRole('link', { name: 'Herunterladen', exact: true })).toHaveAttribute(
      'download',
      '00104-1.jpg',
    )

    // Fast clicks must not select anything.
    for (const target of [
      dialog.getByRole('button', { name: 'Nächstes Foto', exact: true }),
      dialog.getByRole('button', { name: 'Vorheriges Foto', exact: true }),
      dialog.getByText('Stamm 00104'),
      dialog.getByRole('button', { name: 'Foto 1', exact: true }),
    ]) {
      // By position: the arrows are disabled at the ends, where a fast user keeps clicking.
      const box = (await target.boundingBox())!
      for (const clickCount of [2, 3]) {
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { clickCount })
        expect(await page.evaluate(() => window.getSelection()!.toString())).toBe('')
      }
    }

    const photo = dialog.locator('img').first()
    const stage = dialog.locator('div.touch-none')
    await stage.dblclick()
    await expect(
      dialog.getByRole('button', { name: 'Zoom 200 %, auf Einpassen zurücksetzen', exact: true }),
    ).toBeVisible()
    const before = (await photo.boundingBox())!
    await stage.dragTo(stage, {
      sourcePosition: { x: 600, y: 300 },
      targetPosition: { x: 680, y: 340 },
    })
    const after = (await photo.boundingBox())!
    expect(Math.abs(after.x - before.x) + Math.abs(after.y - before.y)).toBeGreaterThan(20)

    await page.keyboard.press('ArrowRight')
    await expect(dialog).toContainText('Foto 2 von 2')
    await expect(dialog.getByText('Foto noch nicht hochgeladen')).toBeVisible()
    await expect(
      dialog.getByRole('button', { name: 'Zoom 100 %, auf Einpassen zurücksetzen', exact: true }),
    ).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })

  for (const width of [360, 390]) {
    test(`centres the zoom buttons of the gallery and fits it into ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 740 })
      await page.goto('/insights/stems/104')
      await signIn(page, 'K7QM4XHT9RDP')
      await page.getByRole('button', { name: 'Foto vergrößern', exact: true }).click()
      const dialog = page.getByRole('dialog')
      const box = async (name: string) =>
        (await dialog.getByRole('button', { name, exact: true }).boundingBox())!
      const [minus, plus, close] = [
        await box('Verkleinern'),
        await box('Vergrößern'),
        await box('Schließen'),
      ]
      // The dialog, not the viewport: a desktop browser keeps its scrollbar beside it.
      const screen = (await dialog.boundingBox())!
      expect((minus.x + plus.x + plus.width) / 2).toBeCloseTo(screen.width / 2, 0)
      expect(close.y + close.height).toBeLessThanOrEqual(plus.y)
      await expect(dialog.getByRole('button', { name: 'Nächstes Foto', exact: true })).toBeHidden()
      expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
    })
  }

  test('zooms with two fingers and a double tap, swipes through the photos and closes', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 740 })
    await page.goto('/insights/stems/104')
    await signIn(page, 'K7QM4XHT9RDP')
    await page.getByRole('button', { name: 'Foto vergrößern', exact: true }).click()
    const dialog = page.getByRole('dialog')
    const zoom = dialog.getByRole('button', { name: /^Zoom/ })

    // Real touches through the Chrome protocol: unlike synthetic events they obey `touch-action`.
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true })
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: number[][]) =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      })
    const swipe = async (from: number[], to: number[]) => {
      await touch('touchStart', from)
      await touch('touchMove', to)
      await touch('touchEnd')
    }

    await touch('touchStart', [150, 400], [240, 400])
    await touch('touchMove', [105, 400], [285, 400])
    await touch('touchEnd')
    await expect(zoom).toHaveText('200 %')
    expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1)
    await zoom.click()

    for (let tap = 0; tap < 2; tap++) {
      await touch('touchStart', [195, 400])
      await touch('touchEnd')
    }
    await expect(zoom).toHaveText('250 %')
    await zoom.click()

    await swipe([300, 400], [100, 410])
    await expect(dialog).toContainText('Foto 2 von 2')
    await swipe([195, 300], [200, 520])
    await expect(dialog).toBeHidden()
  })

  for (const [width, height] of [
    [390, 740],
    [1280, 700],
  ]) {
    for (const [format, w, h] of [
      ['landscape', 1600, 1200],
      ['portrait', 1200, 1600],
    ] as const) {
      test(`keeps the download on the corner of a ${format} photo at ${width}px`, async ({
        page,
      }) => {
        await page.route('**/api/photos/*', (route) =>
          route.fulfill({
            contentType: 'image/svg+xml',
            body: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#888"/></svg>`,
          }),
        )
        await page.setViewportSize({ width, height })
        await page.goto('/insights/stems/104')
        await signIn(page, 'K7QM4XHT9RDP')
        await page.getByRole('button', { name: 'Foto vergrößern', exact: true }).click()
        const dialog = page.getByRole('dialog')
        const download = dialog.getByRole('link', { name: 'Herunterladen', exact: true })
        const photo = dialog.getByRole('img', { name: 'Foto 1 von 2', exact: true })
        const stage = dialog.locator('div.touch-none')
        // How far the button's bottom right corner lies inside that of the photo, or of the photo area where that is nearer
        const insets = async () => {
          const [button, image, area] = [
            (await download.boundingBox())!,
            (await photo.boundingBox())!,
            (await stage.boundingBox())!,
          ]
          expect(button.width).toBe(44)
          return [
            Math.min(image.x + image.width, area.x + area.width) - button.x - button.width,
            Math.min(image.y + image.height, area.y + area.height) - button.y - button.height,
          ]
        }
        // The position is computed with the layout size in whole pixels: up to 1 px off at 400 %.
        const offTarget = async () =>
          Math.max(...(await insets()).map((inset) => Math.abs(inset - 12)))
        await expect.poll(offTarget).toBeLessThanOrEqual(1)
        expect(
          (await photo.boundingBox())!.width / (await photo.boundingBox())!.height,
        ).toBeCloseTo(w / h, 1)

        for (let step = 0; step < 4; step++)
          await dialog.getByRole('button', { name: 'Vergrößern', exact: true }).click()
        await expect(dialog.getByRole('button', { name: /^Zoom 400 %/ })).toBeVisible()
        const area = (await stage.boundingBox())!
        for (const [x, y] of [
          [10, 10],
          [area.width - 10, area.height - 10],
        ]) {
          await stage.dragTo(stage, {
            sourcePosition: { x: area.width / 2, y: area.height / 2 },
            targetPosition: { x, y },
          })
          await expect.poll(offTarget).toBeLessThanOrEqual(1)
        }

        // The download comes right before the thumbnails.
        await dialog.getByRole('button', { name: 'Foto 1', exact: true }).focus()
        await page.keyboard.press('Shift+Tab')
        await expect(download).toBeFocused()
        await expect(download).toHaveCSS('outline-color', 'rgb(255, 255, 255)')
        await expect(download).toHaveCSS('outline-style', 'solid')
      })
    }
  }

  test('keeps the thumbnail of the current photo visible in the strip of the gallery', async ({
    page,
  }) => {
    const photoId = snapshotFixture.attributes.find((attribute) => attribute.type === 'photo')!.id
    await page.route('**/api/insights/snapshot', (route) => {
      const snapshot = structuredClone(snapshotFixture)
      const stem = snapshot.timber_items.find((item) => item.tag_number === '104')!
      const [first] = stem.values[photoId]
      stem.values[photoId] = Array.from({ length: 11 }, (_, n) => ({
        ...first,
        value: `00000000-0000-4000-8000-0000000000${n + 10}`,
        event_id: `photo-${n}`,
      }))
      return route.fulfill({ json: snapshot })
    })
    await page.setViewportSize({ width: 390, height: 740 })
    await page.goto('/insights/stems/104')
    await signIn(page, 'K7QM4XHT9RDP')
    await page.getByRole('button', { name: 'Foto 11', exact: true }).click()
    await page.getByRole('button', { name: 'Foto vergrößern', exact: true }).click()

    const dialog = page.getByRole('dialog')
    const thumbnail = (position: number) =>
      dialog.getByRole('button', { name: `Foto ${position}`, exact: true })
    await expect(thumbnail(11)).toBeInViewport({ ratio: 1 })
    for (let position = 10; position >= 1; position--) {
      await page.keyboard.press('ArrowLeft')
      await expect(thumbnail(position)).toBeInViewport({ ratio: 1 })
    }
    for (let position = 2; position <= 11; position++) {
      await page.keyboard.press('ArrowRight')
      await expect(thumbnail(position)).toBeInViewport({ ratio: 1 })
    }
    // Only the strip has scrolled.
    expect(await dialog.evaluate((element) => [element.scrollLeft, element.scrollTop])).toEqual([
      0, 0,
    ])
  })

  test('puts Fotos left (40 %), Balken, Kennzahlen, Merkmale and Verlauf right (60 %), one column below 900px', async ({
    page,
  }) => {
    const box = async (name: string) =>
      (await (
        name === 'Fotos'
          ? page.locator('section[aria-label="Fotos"]')
          : page.locator('section, details').filter({ hasText: new RegExp(`^\\s*${name}`) })
      ).boundingBox())!
    await page.setViewportSize({ width: 1200, height: 900 })
    await page.goto('/insights/stems/104')
    await signIn(page, 'K7QM4XHT9RDP')
    await expect(page.locator('h1')).toHaveText('00104')
    const [photos, beams, figures, values, history] = [
      await box('Fotos'),
      await box('Balken'),
      await box('Kennzahlen'),
      await box('Merkmale'),
      await box('Verlauf'),
    ]
    expect(beams.x).toBeGreaterThan(photos.x + 300)
    for (const right of [figures, values, history]) expect(right.x).toBe(beams.x)
    expect(beams.y).toBeLessThan(figures.y)
    expect(figures.y).toBeLessThan(values.y)
    expect(values.y).toBeLessThan(history.y)
    // 2fr | 3fr with a 24 px gap: the photo card takes 40 % of the width without the gap
    expect(photos.width / values.width).toBeCloseTo(2 / 3, 1)

    await page.setViewportSize({ width: 600, height: 900 })
    const ys = [
      await box('Fotos'),
      await box('Balken'),
      await box('Kennzahlen'),
      await box('Merkmale'),
      await box('Verlauf'),
    ]
    expect(ys.map((heading) => heading.x)).toEqual(Array(5).fill(ys[0].x))
    expect([...ys].map((heading) => heading.y)).toEqual(
      [...ys].map((heading) => heading.y).sort((a, b) => a - b),
    )
  })

  test('shows the key figures and opens and closes the formula of one', async ({ page }) => {
    await page.goto('/insights/stems/104')
    await signIn(page, 'K7QM4XHT9RDP')
    const card = page.locator('section', {
      has: page.getByRole('heading', { name: 'Kennzahlen', exact: true }),
    })
    await expect(card).toContainText('0,502 fm')
    await expect(card).toContainText('aus 40 × 39 cm und 4,10 m')
    await expect(card).toContainText('60 %')

    const info = card.getByRole('button', { name: 'Formel für Rundholz anzeigen', exact: true })
    const formula = page.getByRole('dialog')
    await expect(info).toHaveAttribute('aria-expanded', 'false')
    await info.click()
    await expect(info).toHaveAttribute('aria-expanded', 'true')
    await expect(formula).toContainText('0,785 × 0,40 m × 0,39 m × 4,10 m')
    await expect(formula).toContainText('Vorläufige Formel')

    await page.keyboard.press('Escape')
    await expect(formula).toBeHidden()
    await info.click()
    await expect(formula).toBeVisible()
    await page.getByRole('heading', { name: 'Merkmale', exact: true }).click()
    await expect(formula).toBeHidden()
  })

  test('keeps the photos in view under the header from 900px on, and does not stick below', async ({
    page,
  }) => {
    const photos = page.locator('section[aria-label="Fotos"]')
    await page.setViewportSize({ width: 1200, height: 600 })
    await page.goto('/insights/stems/104')
    await signIn(page, 'K7QM4XHT9RDP')
    await expect(page.locator('h1')).toHaveText('00104')
    await page.locator('summary', { hasText: 'Verlauf' }).click()
    for (const width of [1200, 960]) {
      await page.setViewportSize({ width, height: 600 })
      await page.evaluate(() => window.scrollTo(0, 400))
      // 24 px under the sticky header
      const header = (await page.getByRole('banner').boundingBox())!
      expect(header.y).toBe(0)
      expect(Math.abs((await photos.boundingBox())!.y - (header.height + 24))).toBeLessThan(2)
    }

    // in a short window the header scrolls away, the photos stay 24 px below the top
    await page.setViewportSize({ width: 960, height: 450 })
    await page.evaluate(() => window.scrollTo(0, 400))
    await expect(page.getByRole('banner')).not.toBeInViewport()
    expect(Math.abs((await photos.boundingBox())!.y - 24)).toBeLessThan(2)

    await page.setViewportSize({ width: 600, height: 500 })
    await page.evaluate(() => window.scrollTo(0, 700))
    expect((await photos.boundingBox())!.y).toBeLessThan(0)
  })

  test('gives thumbnails their own height and keeps the sticky frame in view', async ({ page }) => {
    const photoId = snapshotFixture.attributes.find((attribute) => attribute.type === 'photo')!.id
    let count = 1
    await page.route('**/api/insights/snapshot', (route) => {
      const snapshot = structuredClone(snapshotFixture)
      const stem = snapshot.timber_items.find((item) => item.tag_number === '104')!
      const [first] = stem.values[photoId]
      stem.values[photoId] = Array.from({ length: count }, (_, n) => ({
        ...first,
        value: `00000000-0000-4000-8000-0000000000${n + 10}`,
        event_id: `photo-${n}`,
      }))
      return route.fulfill({ json: snapshot })
    })
    await page.setViewportSize({ width: 390, height: 800 })
    const frame = page.locator('section[aria-label="Fotos"]')
    const stage = frame.getByRole('button', { name: 'Foto vergrößern', exact: true })
    const sizes: { stage: number; frame: number }[] = []
    await page.goto('/insights/stems/104')
    await signIn(page, 'K7QM4XHT9RDP')
    // The reload below must not interrupt the sign-in.
    await expect(page.locator('h1')).toHaveText('00104')
    for (count of [1, 3, 11]) {
      await page.reload()
      await expect(frame).toContainText(`Foto 1 von ${count}`)
      sizes.push({
        stage: (await stage.boundingBox())!.height,
        frame: (await frame.boundingBox())!.height,
      })
    }
    expect(sizes[0].frame).toBe(500)
    expect(sizes.map((size) => size.stage)).toEqual(Array(3).fill(sizes[0].stage))
    expect(sizes[1].frame).toBeGreaterThan(sizes[0].frame)
    expect(sizes[2].frame).toBeGreaterThan(sizes[1].frame)

    // 64 px thumbnails below 900 px, 48 px from there on
    const thumbnail = (position: number) =>
      frame.getByRole('button', { name: `Foto ${position}`, exact: true })
    expect((await thumbnail(1).boundingBox())!.width).toBe(64)
    count = 13
    await page.setViewportSize({ width: 1448, height: 800 })
    await page.reload()
    await expect(frame).toContainText('Foto 1 von 13')
    const tops = new Set<number>()
    for (let position = 1; position <= 13; position++) {
      const box = (await thumbnail(position).boundingBox())!
      expect(box.width).toBe(48)
      tops.add(box.y)
    }
    expect(tops.size).toBe(2)
    await page.locator('summary', { hasText: 'Verlauf' }).click()
    await page.evaluate(() => window.scrollTo(0, 300))
    await expect(frame).toBeInViewport({ ratio: 1 })
    await page.locator('summary', { hasText: 'Verlauf' }).click()

    await page.setViewportSize({ width: 1280, height: 700 })
    await page.locator('summary', { hasText: 'Verlauf' }).click()
    await page.evaluate(() => window.scrollTo(0, 300))
    await expect(frame).toBeInViewport({ ratio: 1 })
    expect((await stage.boundingBox())!.height).toBeGreaterThanOrEqual(240)
  })

  test('opens the history as a timeline by device time and turns the chevron', async ({ page }) => {
    await page.goto('/insights/stems/104')
    await signIn(page, 'K7QM4XHT9RDP')
    const details = page.locator('details', { hasText: 'Verlauf' })
    const summary = details.locator('summary')
    await expect(summary).toHaveText('Verlauf')
    await expect(details).not.toHaveAttribute('open', '')
    await expect(details.getByText('Aaron Bauer')).toBeHidden()

    await summary.focus()
    await page.keyboard.press('Enter')
    await expect(details).toHaveAttribute('open', '')
    await expect(summary.locator('svg')).toHaveCSS('rotate', '180deg')
    await expect(details.getByText('31.10.')).toBeVisible()
    await expect(details.getByText('11:46')).toBeVisible()
    await expect(details.getByText('Aaron Bauer')).toBeVisible()
    await expect(details.getByText('Balken 00104-C')).toBeVisible()
    await expect(details.getByText('übertragen')).toHaveCount(0)

    await summary.click()
    await expect(details).not.toHaveAttribute('open', '')
  })

  for (const width of [1000, 390]) {
    test(`does not scroll the page sideways at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/insights/stems/104')
      await signIn(page, 'K7QM4XHT9RDP')
      await expect(page.locator('h1')).toHaveText('00104')
      await expect(page.locator('summary', { hasText: /^\s*Verlauf\s*$/ })).toBeVisible()
      await page.locator('summary', { hasText: /^\s*Verlauf\s*$/ }).click()
      expect(await overflowWidth(page)).toBe(0)
    })
  }
})
