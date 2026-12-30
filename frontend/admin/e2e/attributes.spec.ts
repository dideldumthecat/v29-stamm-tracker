import { test, expect, type Locator, type Page } from '@playwright/test'

import { fakeApi, signIn, overflowWidth, openSettingsPage, mainNavigation } from './helpers'

test.beforeEach(async ({ page }) => fakeApi(page))

test.describe('attributes', () => {
  test.beforeEach(async ({ page }) => {
    // Selecting scrolls the page; without animation the measurements below do not have to wait for it (one test has it with)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/insights/activity')
    await signIn(page, 'K7QM4XHT9RDP')
    await openSettingsPage(page, 'Merkmale')
    await expect(page).toHaveURL(/\/admin\/attributes$/)
  })

  test('opens from the gear, which is white there, and shows the preview with its count', async ({
    page,
  }) => {
    await expect(page.locator('h1')).toHaveText('Merkmale')
    // below `lg` there is no gear: there the entry in the menu is white (mobile-menu.spec.ts)
    await page.setViewportSize({ width: 1280, height: 800 })
    await expect(page.getByRole('button', { name: 'Verwaltung', exact: true })).toHaveCSS(
      'background-color',
      'rgb(255, 255, 255)',
    )
    await expect(page.getByText('8 Merkmale', { exact: true })).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Nichts ausgewählt', exact: true }),
    ).toBeVisible()

    await page.getByRole('button', { name: 'Balken', exact: true }).click()
    await expect(page).toHaveURL(/view=beam/)
    await expect(page.getByText('8 Merkmale', { exact: true })).toBeVisible()
  })

  test('selects a field, saves a change and keeps the selection', async ({ page }) => {
    await page.getByRole('button', { name: 'Lagerplatz', exact: true }).click()
    await expect(page).toHaveURL(/attribute=/)
    await expect(
      page.getByRole('heading', { name: 'Lagerplatz', level: 2, exact: true }),
    ).toBeVisible()
    const save = page.getByRole('button', { name: 'Speichern', exact: true })
    await expect(save).toBeDisabled()

    await page.getByLabel('Name', { exact: true }).fill('Ort')
    await expect(save).toBeEnabled()
    await save.click()

    await expect(page.getByRole('button', { name: 'Ort', exact: true })).toHaveAttribute(
      'aria-current',
      'true',
    )
    await expect(page.getByRole('heading', { name: 'Ort', level: 2, exact: true })).toBeVisible()
    await expect(save).toBeDisabled()
    await expect(page.getByText('Merkmal gespeichert', { exact: true })).toBeVisible()
    // the confirmation goes away by itself
    await expect(page.getByText('Merkmal gespeichert', { exact: true })).toHaveCount(0, {
      timeout: 6000,
    })
  })

  test('keeps the scroll position after saving, without a focus ring on the heading', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 420 })
    await page.getByRole('button', { name: 'Lagerplatz', exact: true }).click()
    await page.getByLabel('Name', { exact: true }).fill('Ort')
    const save = page.getByRole('button', { name: 'Speichern', exact: true })
    await save.scrollIntoViewIfNeeded()
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const before = await page.evaluate(() => window.scrollY)
    await save.click()
    await expect(page.getByText('Merkmal gespeichert', { exact: true })).toBeVisible()
    const heading = page.getByRole('heading', { name: 'Ort', level: 2, exact: true })
    await expect(heading).toBeFocused()
    expect(await page.evaluate(() => window.scrollY)).toBe(before)
    await expect(heading).toHaveCSS('outline-style', 'none')
  })

  test('shows no focus ring on the heading after saving with Enter', async ({ page }) => {
    await page.getByRole('button', { name: 'Lagerplatz', exact: true }).click()
    await page.getByLabel('Name', { exact: true }).fill('Ort')
    await page.getByLabel('Name', { exact: true }).press('Enter')
    const heading = page.getByRole('heading', { name: 'Ort', level: 2, exact: true })
    await expect(heading).toBeFocused()
    await expect(heading).toHaveCSS('outline-style', 'none')
  })

  test('asks before unsaved changes are lost, with its own dialog', async ({ page }) => {
    await page.getByRole('button', { name: 'Lagerplatz', exact: true }).click()
    await page.getByLabel('Name', { exact: true }).fill('Ort')

    await page.getByRole('button', { name: 'Holzart', exact: true }).click()
    const dialog = page.getByRole('alertdialog', { name: 'Änderungen verwerfen?', exact: true })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Weiter bearbeiten', exact: true }).click()
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Ort')

    await page.getByRole('button', { name: 'Holzart', exact: true }).click()
    await dialog.getByRole('button', { name: 'Verwerfen', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Holzart', level: 2, exact: true }),
    ).toBeVisible()
  })

  test('changes the type of an attribute without values through the tiles, only "Speichern" keeps it', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Lieferdatum', exact: true }).click()
    await page.getByRole('button', { name: 'ändern', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Typ ändern', level: 2, exact: true }),
    ).toBeVisible()

    // "Abbrechen" leads back to the form without a change
    await page.getByRole('button', { name: 'Abbrechen', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Lieferdatum', level: 2, exact: true }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Speichern', exact: true })).toBeDisabled()

    await page.getByRole('button', { name: 'ändern', exact: true }).click()
    await page.getByRole('button', { name: /^Text/ }).click()
    await expect(page.getByRole('button', { name: 'Speichern', exact: true })).toBeEnabled()
    await page.getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(page.getByText('Merkmal gespeichert', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Speichern', exact: true })).toBeDisabled()
    await expect(page.getByLabel('Genauigkeit')).toHaveCount(0)
  })

  test('closes the form with the X: the selection ends, the focus goes to the attribute, unsaved changes are asked about', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Lagerplatz', exact: true }).click()
    await page.getByRole('button', { name: 'Schließen', exact: true }).click()
    await expect(page).not.toHaveURL(/attribute=/)
    await expect(page.getByText('Nichts ausgewählt', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Lagerplatz', exact: true })).toBeFocused()

    await page.getByRole('button', { name: 'Lagerplatz', exact: true }).click()
    await page.getByLabel('Name', { exact: true }).fill('Ort')
    await page.getByRole('button', { name: 'Schließen', exact: true }).click()
    const dialog = page.getByRole('alertdialog', { name: 'Änderungen verwerfen?', exact: true })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Verwerfen', exact: true }).click()
    await expect(page.getByText('Nichts ausgewählt', { exact: true })).toBeVisible()
  })

  test('lets a system attribute change name and description only', async ({ page }) => {
    await page.getByRole('button', { name: 'Gesägt (Systemmerkmal)', exact: true }).click()
    await expect(
      page.getByText(
        'Systemmerkmal: Name und Beschreibung änderst du hier, der Rest ist im Code festgelegt.',
      ),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Speichern', exact: true })).toBeDisabled()
    await page.getByLabel('Name', { exact: true }).fill('Fertig gesägt')
    await page.getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(page.getByText('Merkmal gespeichert')).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Fertig gesägt (Systemmerkmal)', exact: true }),
    ).toBeVisible()
  })

  // "Merkmal hinzufügen" exists twice: dashed under the preview, and in the card "Nichts ausgewählt" in the settings column
  const addButtons = {
    'the button under the preview': (page: Page) =>
      page
        .locator('[aria-label="Vorschau"]')
        .locator('xpath=../following-sibling::button')
        .filter({ hasText: 'Merkmal hinzufügen' }),
    'the button in the card "Nichts ausgewählt"': (page: Page) =>
      page
        .locator('[data-settings-column]')
        .getByRole('button', { name: 'Merkmal hinzufügen', exact: true }),
  }

  for (const [way, addButton] of Object.entries(addButtons)) {
    test(`creates an attribute with ${way}: type tiles, form with live preview, then it stays selected`, async ({
      page,
    }) => {
      await addButton(page).click()
      await expect(page).toHaveURL(/attribute=new/)
      await expect(
        page.getByRole('heading', { name: 'Neues Merkmal', level: 2, exact: true }),
      ).toBeVisible()
      await expect(page.getByText('Unbenanntes Merkmal', { exact: true })).toBeVisible()

      await page
        .getByRole('button', {
          name: 'Datum z. B. Lieferdatum, Fällzeitpunkt (nur Monat)',
          exact: true,
        })
        .click()
      await page.getByLabel('Name', { exact: true }).fill('Eingang')
      await page.getByLabel('Genauigkeit').selectOption('month')
      await expect(page.getByRole('button', { name: 'Eingang', exact: true })).toContainText(
        'MM / JJJJ',
      )

      await page.getByRole('button', { name: 'Anlegen', exact: true }).click()
      await expect(page.getByText('9 Merkmale', { exact: true })).toBeVisible()
      await expect(page.getByText('Merkmal gespeichert', { exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Eingang', exact: true })).toHaveAttribute(
        'aria-current',
        'true',
      )
      await expect(page.getByRole('button', { name: 'Speichern', exact: true })).toBeDisabled()
    })

    test(`asks before the page is left with a draft started with ${way}`, async ({ page }) => {
      await addButton(page).click()
      await page.getByRole('button', { name: 'Text z. B. Bemerkung', exact: true }).click()
      await page.getByLabel('Name', { exact: true }).fill('Bemerkung')

      const leave = async () =>
        (await mainNavigation(page)).getByRole('link', { name: 'Aktivität', exact: true }).click()

      await leave()
      const dialog = page.getByRole('alertdialog', { name: 'Änderungen verwerfen?', exact: true })
      await expect(dialog).toBeVisible()
      await dialog.getByRole('button', { name: 'Weiter bearbeiten', exact: true }).click()
      await expect(page).toHaveURL(/\/admin\/attributes/)

      await leave()
      await dialog.getByRole('button', { name: 'Verwerfen', exact: true }).click()
      await expect(page).toHaveURL(/\/insights\/activity/)
    })
  }

  test('shows the bin beside a new option only after its field was left, and saves one that was only typed', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Merkmal hinzufügen', exact: true }).first().click()
    await page.getByRole('button', { name: /^Auswahl/ }).click()
    await page.getByLabel('Name', { exact: true }).fill('Farbe')
    await expect(
      page.getByText('Erfassbar nur am Stamm. Balken haben dieses Merkmal nicht.', { exact: true }),
    ).toBeVisible()

    // typing: no button and no place reserved, the field gets narrower by the column (44 px and the 4 px gap) when the bin appears
    const first = page.getByLabel('Auswahl-Option 1', { exact: true })
    const width = (await first.boundingBox())!.width
    await first.fill('Rot')
    await expect(page.getByRole('button', { name: /löschen$/ })).toHaveCount(0)
    // a click beside the field: the bin appears, the option stays
    await page.getByLabel('Name', { exact: true }).click()
    await expect(page.getByRole('button', { name: '„Rot“ löschen', exact: true })).toBeVisible()
    await expect(first).toHaveValue('Rot')
    expect((await first.boundingBox())!.width).toBeCloseTo(width - 48, 0)

    await page.getByRole('button', { name: 'Auswahl-Option hinzufügen', exact: true }).click()
    await page.getByLabel('Auswahl-Option 2', { exact: true }).fill('Blau')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: '„Blau“ löschen', exact: true })).toBeVisible()

    // an empty one: leave it, then delete it
    await page.getByRole('button', { name: 'Auswahl-Option hinzufügen', exact: true }).click()
    await page.getByLabel('Name', { exact: true }).click()
    await page.getByRole('button', { name: 'Leere Auswahl-Option löschen', exact: true }).click()
    await expect(page.getByLabel('Auswahl-Option 3', { exact: true })).toHaveCount(0)

    await page.getByRole('button', { name: 'Auswahl-Option hinzufügen', exact: true }).click()
    await page.getByLabel('Auswahl-Option 3', { exact: true }).fill('Grün')
    await page.getByRole('button', { name: 'Anlegen', exact: true }).click()
    await expect(page.getByText('Merkmal gespeichert', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Speichern', exact: true })).toBeDisabled()
    await expect(page.getByLabel('Auswahl-Option 3', { exact: true })).toHaveValue('Grün')
  })

  test('sorts with the arrow keys and the order stays after a reload', async ({ page }) => {
    const names = () =>
      page
        .locator(
          '[aria-label="Vorschau"] button[aria-current], [aria-label="Vorschau"] li > div > button:first-child',
        )
        .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')))
    expect((await names())[0]).toBe('Holzart')

    await page.getByRole('button', { name: 'Holzart verschieben', exact: true }).focus()
    await page.keyboard.press('ArrowDown')
    await expect.poll(async () => (await names())[1]).toBe('Holzart')
    await expect(
      page.getByRole('button', { name: 'Holzart verschieben', exact: true }),
    ).toBeFocused()

    await page.reload()
    await expect.poll(async () => (await names())[1]).toBe('Holzart')
  })

  test('sorts by dragging the handle', async ({ page }) => {
    // tall enough that the handles are clear of the window edges, where the page would scroll on during a drag
    await page.setViewportSize({ width: 1280, height: 1600 })
    const first = page.getByRole('button', { name: 'Holzart verschieben', exact: true })
    const third = page.getByRole('button', { name: 'Lieferdatum verschieben', exact: true })
    const from = (await first.boundingBox())!
    const to = (await third.boundingBox())!

    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2 + 20, { steps: 8 })
    await page.mouse.up()

    // the position in the list is what the drag changes
    await expect(page.locator('[aria-label="Vorschau"] > li').nth(2)).toContainText('Holzart')
    await expect(page.locator('[aria-label="Vorschau"] > li').nth(0)).toContainText('Fälldatum')
  })

  // The card and the arrow, measured against the selected field (the visible frame of its button)
  const centerY = async (locator: Locator) => {
    const box = (await locator.boundingBox())!
    return box.y + box.height / 2
  }

  test('starts the card at the height of the selected field from 1024px on, with the arrow pointing at it, and the page jumps to it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    // a field far down the preview: the page jumps, the field and the card start under the bar
    const field = page.getByRole('button', { name: 'Holzfeuchte', exact: true })
    await field.click()
    await expectAtScrollTarget(page, field)

    const card = page.getByRole('region', { name: 'Holzfeuchte', exact: true })
    await expect(card).toBeVisible()
    expect(Math.abs((await card.boundingBox())!.y - (await field.boundingBox())!.y)).toBeLessThan(2)
    // the arrow sits on the card's left edge at the middle of the field, and the card has no scrollbar of its own
    const arrow = page.locator('[data-card-arrow]')
    expect(Math.abs((await centerY(arrow)) - (await centerY(field)))).toBeLessThan(2)
    const left = (await card.boundingBox())!.x
    expect(
      Math.abs((await arrow.boundingBox())!.x + (await arrow.boundingBox())!.width / 2 - left),
    ).toBeLessThan(2)
    const scrollers = await page
      .locator('[data-settings-column]')
      .evaluate(
        (column) =>
          [column, ...column.querySelectorAll('*')].filter(
            (el) =>
              /auto|scroll/.test(getComputedStyle(el).overflowY) &&
              el.scrollHeight > el.clientHeight,
          ).length,
      )
    expect(scrollers).toBe(0)

    // nothing selected: the card stands at the top again, without an arrow
    await page.getByRole('button', { name: 'Schließen', exact: true }).click()
    await expect(page.locator('[data-card-arrow]')).toHaveCount(0)
    const preview = (await page.getByRole('list', { name: 'Vorschau', exact: true }).boundingBox())!
    const column = (await page.locator('[data-settings-column]').boundingBox())!
    // the preview card has 8 px of padding above its list
    expect(Math.abs(column.y - (preview.y - 8))).toBeLessThan(2)
  })

  // Under the header and the bar, with the distance of every other scroll target
  const scrollPaddingTop = (page: Page) =>
    page.evaluate(() =>
      Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
    )

  // Where the scroll lands: the field starts under the header and the bar, or the page ends before it can get there
  const expectAtScrollTarget = async (page: Page, field: Locator) => {
    await expect
      .poll(async () => {
        const y = (await field.boundingBox())!.y
        const top = await scrollPaddingTop(page)
        const atEnd = await page.evaluate(
          () =>
            Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight,
        )
        return y >= top - 2 && (atEnd || Math.abs(y - top) < 2)
      })
      .toBe(true)
  }

  test('scrolls to the selected field when the page is opened with it in the URL', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 420 })
    await page.getByRole('button', { name: 'Holzfeuchte', exact: true }).click()
    await expect(page).toHaveURL(/attribute=/)
    const url = page.url()

    // opened again: the page starts at the top and scrolls to the field
    await page.goto(url)
    await expectAtScrollTarget(page, page.getByRole('button', { name: 'Holzfeuchte', exact: true }))
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  })

  test('scrolls to the selection that the back button brings, wherever the browser would put the page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 420 })
    await page.getByRole('button', { name: 'Holzfeuchte', exact: true }).click()
    await expect(page).toHaveURL(/attribute=/)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.getByRole('button', { name: 'Holzart', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Holzart', exact: true })).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, 0))

    await page.goBack()
    const field = page.getByRole('button', { name: 'Holzfeuchte', exact: true })
    await expect(field).toBeInViewport()
    expect(Math.abs((await field.boundingBox())!.y - (await scrollPaddingTop(page)))).toBeLessThan(
      2,
    )
  })

  test('starts the type tiles and the form of a new attribute at the placeholder', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page
      .locator('[data-settings-column]')
      .getByRole('button', { name: 'Merkmal hinzufügen', exact: true })
      .click()
    const placeholder = page.locator('[data-placeholder]')
    const card = page.getByRole('region', { name: 'Neues Merkmal', exact: true })
    await expect(card).toBeVisible()
    await expectAtScrollTarget(page, placeholder)
    expect(
      Math.abs((await card.boundingBox())!.y - (await placeholder.boundingBox())!.y),
    ).toBeLessThan(2)
    expect(
      Math.abs((await centerY(page.locator('[data-card-arrow]'))) - (await centerY(placeholder))),
    ).toBeLessThan(2)
  })

  test('has a long form that grows downwards, with the page scrolling to the buttons at the end of the card and nothing stuck', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 420 })
    const field = page.getByRole('button', { name: 'Lagerplatz', exact: true })
    await field.click()
    await expectAtScrollTarget(page, field)
    const card = page.getByRole('region', { name: 'Lagerplatz', exact: true })
    const save = page.getByRole('button', { name: 'Speichern', exact: true })
    const bottomOf = async (locator: Locator) => {
      const box = (await locator.boundingBox())!
      return box.y + box.height
    }

    // the card reaches below the window, the buttons are at its end and out of view
    expect(await bottomOf(card)).toBeGreaterThan(420)
    await expect(save).not.toBeInViewport()
    // no box of its own: the card is as high as its content
    expect(
      await card.evaluate((element) => element.scrollHeight - element.clientHeight),
    ).toBeLessThanOrEqual(0)

    // the page scrolls down to them, they stay at the end of the card (20 px padding and the 1 px frame below the button)
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect(save).toBeInViewport()
    expect(Math.abs((await bottomOf(card)) - (await bottomOf(save)) - 21)).toBeLessThan(2)
    const y = await save.evaluate((element) => element.getBoundingClientRect().top + scrollY)
    await page.evaluate(() => window.scrollBy(0, -100))
    expect(await save.evaluate((element) => element.getBoundingClientRect().top + scrollY)).toBe(y)
  })

  test('scrolls smoothly to the field unless the motion is reduced', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 1280, height: 420 })
    const field = page.getByRole('button', { name: 'Holzfeuchte', exact: true })
    await field.click()

    await expectAtScrollTarget(page, field)
    await expect(page.getByRole('region', { name: 'Holzfeuchte', exact: true })).toBeVisible()
  })

  test('puts the card below the preview under 1024px, without an arrow', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 900 })
    await page.getByRole('button', { name: 'Lagerplatz', exact: true }).click()
    const card = page.getByRole('region', { name: 'Lagerplatz', exact: true })
    await expect(card).toBeVisible()
    const preview = (await page.getByRole('list', { name: 'Vorschau', exact: true }).boundingBox())!
    expect((await card.boundingBox())!.y).toBeGreaterThanOrEqual(preview.y + preview.height)
    await expect(page.locator('[data-card-arrow]')).toBeHidden()
  })

  test('moves the card and the arrow along with the selected field when it is sorted', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    const field = page.getByRole('button', { name: 'Holzart', exact: true })
    await field.click()
    await expectAtScrollTarget(page, field)
    // at the top of the page, where the browser does not keep the position of the page by scrolling when the fields change places
    await page.evaluate(() => window.scrollTo(0, 0))
    const card = page.getByRole('region', { name: 'Holzart', exact: true })
    await expect(card).toBeVisible()
    const before = (await card.boundingBox())!.y

    await page.getByRole('button', { name: 'Holzart verschieben', exact: true }).focus()
    await page.keyboard.press('ArrowDown')
    await expect.poll(async () => (await card.boundingBox())!.y).toBeGreaterThan(before + 40)
    expect(Math.abs((await card.boundingBox())!.y - (await field.boundingBox())!.y)).toBeLessThan(2)
    expect(
      Math.abs((await centerY(page.locator('[data-card-arrow]'))) - (await centerY(field))),
    ).toBeLessThan(2)
  })

  test('stays free of sideways scrolling', async ({ page }) => {
    await page.getByRole('button', { name: 'Lagerplatz', exact: true }).click()
    expect(await overflowWidth(page)).toBe(0)
  })
})
