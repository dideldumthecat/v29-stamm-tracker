import { test, expect, type Locator, type Page } from '@playwright/test'
import { snapshotFixture } from '../src/__tests__/fakeSnapshot'

import {
  fakeApi,
  signIn,
  pageWidth,
  overflowWidth,
  filterName,
  withFilterRow,
  resultsBar,
  mainNavigation,
} from './helpers'

test.beforeEach(async ({ page }) => fakeApi(page))

test.describe('stem list', () => {
  const tags = (page: Page) => page.locator('tbody th')
  // On a phone the emulated window cannot scroll sideways (see below), so a head button far to the right is out of reach for a click.
  // The filter bar has buttons of the same names, so these are the ones in the table head.
  const headButton = (page: Page, name: string) =>
    page.locator('thead').getByRole('button', { name, exact: true })
  const sortOn = (page: Page, name: string) => headButton(page, name).dispatchEvent('click')
  const bar = (page: Page) => page.locator('form').filter({ has: page.getByLabel('Kennung') })
  const filterButton = (page: Page, name: string) =>
    bar(page)
      .getByRole('button', { name: filterName(name), exact: true })
      .filter({ hasText: name })

  test('Balken lists the beams, filters by tag, opens a beam and keeps its own URL; the path follows the kind', async ({
    page,
  }) => {
    await withFilterRow(page)
    await page.goto('/insights/activity')
    await signIn(page, 'K7QM4XHT9RDP')
    const links = (await mainNavigation(page)).getByRole('link')
    await expect(links).toHaveText(['Dashboard', 'Aktivität', 'Polter', 'Stämme', 'Balken'])
    await links.filter({ hasText: 'Balken' }).click()
    await expect(page).toHaveURL(/\/insights\/beams$/)
    await expect(page.locator('h1')).toHaveText('Balken')
    await expect(page.getByText('3 Balken', { exact: true })).toBeVisible()
    await expect(tags(page)).toHaveText(['00104-A', '00104-B', '00104-C'])
    await expect(page.getByRole('columnheader', { name: 'Balken', exact: true })).toHaveAttribute(
      'aria-sort',
      'ascending',
    )

    await page.getByRole('textbox', { name: 'Kennung', exact: true }).fill('104-B')
    await expect(page).toHaveURL(/\/insights\/beams\?tags=104-B$/)
    await expect(tags(page)).toHaveText(['00104-B'])
    await expect(page.getByText('1 von 3 Balken')).toBeVisible()

    await page.getByRole('link', { name: '00104-B', exact: true }).click()
    await expect(page).toHaveURL(/\/insights\/beams\/104-B$/)
    await page.getByRole('button', { name: 'Zurück', exact: true }).click()
    await expect(page).toHaveURL(/\/insights\/beams\?tags=104-B$/)

    // the list of stems has its own filter state
    await (await mainNavigation(page)).getByRole('link', { name: 'Stämme', exact: true }).click()
    await expect(page).toHaveURL(/\/insights\/stems$/)
    await expect(page.getByText('4 Stämme', { exact: true })).toBeVisible()

    // a tag on the path of the other kind goes to the right one
    await page.goto('/insights/beams/104')
    await expect(page).toHaveURL(/\/insights\/stems\/104$/)
    await page.goto('/insights/stems/104-A')
    await expect(page).toHaveURL(/\/insights\/beams\/104-A$/)
  })

  test('opens from the navigation, sorts, filters by tag and keeps both through the detail view', async ({
    page,
  }) => {
    await withFilterRow(page)
    await page.goto('/insights/activity')
    await signIn(page, 'K7QM4XHT9RDP')
    const navigation = await mainNavigation(page)
    await navigation.getByRole('link', { name: 'Stämme', exact: true }).click()
    await expect(page).toHaveURL(/\/insights\/stems$/)
    await expect(page.locator('h1')).toHaveText('Stämme')
    await expect(page.getByText('4 Stämme', { exact: true })).toBeVisible()
    await expect(tags(page)).toHaveText(['00007', '00104', '01500', 'ohne Kennung'])

    await sortOn(page, 'Balken')
    await expect(page).toHaveURL(/\?sort=Balken$/)
    await sortOn(page, 'Balken')
    await expect(page).toHaveURL(/\?sort=Balken&dir=desc$/)
    await expect(page.getByRole('columnheader', { name: 'Balken', exact: true })).toHaveAttribute(
      'aria-sort',
      'descending',
    )
    await expect(tags(page).first()).toHaveText('00104')

    await page.getByRole('textbox', { name: 'Kennung', exact: true }).fill('1-200')
    await expect(page).toHaveURL(/tags=1-200/)
    await expect(page.getByText('2 von 4 Stämmen')).toBeVisible()

    // The phone emulation makes the whole page its window and cannot scroll or pan it (see above): the first row lies below the visible part since the
    // filter bar has two more buttons. A person would pan to it, so the window is made tall enough to show it.
    const size = page.viewportSize()!
    await page.setViewportSize({ width: size.width, height: Math.max(size.height, 1200) })
    await page.getByRole('link', { name: '00104', exact: true }).click()
    await expect(page).toHaveURL(/\/insights\/stems\/104$/)
    await expect(page.locator('h1')).toHaveText('00104')

    await page.getByRole('button', { name: 'Zurück', exact: true }).click()
    await expect(page).toHaveURL(/\/insights\/stems\?tags=1-200&sort=Balken&dir=desc$/)
    await expect(page.getByRole('textbox', { name: 'Kennung', exact: true })).toHaveValue('1-200')
    await expect(page.getByText('2 von 4 Stämmen')).toBeVisible()
    await expect(tags(page).first()).toHaveText('00104')
  })

  test('sorts the notes by whether there is one: with a note first, then without', async ({
    page,
  }) => {
    await page.goto('/insights/stems')
    await signIn(page, 'K7QM4XHT9RDP')
    await sortOn(page, 'Notiz')
    await expect(tags(page)).toHaveText(['00104', 'ohne Kennung', '00007', '01500'])
    await sortOn(page, 'Notiz')
    await expect(tags(page)).toHaveText(['00007', '01500', '00104', 'ohne Kennung'])
  })

  test('writes filters and sort with their names, and the copied link opens the same list', async ({
    page,
  }) => {
    await withFilterRow(page)
    await page.goto('/insights/stems')
    await signIn(page, 'K7QM4XHT9RDP')
    await page.goto('/insights/stems?Lagerplatz=Polter Süd,Polter Nord&sort=Geändert&dir=desc')
    const chips = page.getByRole('list', { name: 'Aktive Filter', exact: true })
    await expect(chips).toHaveText(/Lagerplatz: Polter Nord, Polter Süd/)
    // any change rewrites the URL in the readable form
    await page.getByRole('textbox', { name: 'Kennung', exact: true }).fill('1-1999')
    await expect(page).toHaveURL(/tags=1-1999/)
    const link = page.url()
    expect(new URL(link).searchParams.get('Lagerplatz')).toBe('Polter Süd,Polter Nord')
    expect(new URL(link).searchParams.get('sort')).toBe('Geändert')

    // a fresh load of the copied link (the fake API belongs to this page, a second tab would have none)
    await page.goto(link)
    await expect(chips).toHaveText('Kennung: 1-1999Lagerplatz: Polter Nord, Polter Süd')
  })

  // Many stems, so that the page has to scroll down
  async function openLong(page: Page, size: { width: number; height: number }) {
    await page.setViewportSize(size)
    const stems = Array.from({ length: 60 }, (_, index) => ({
      ...snapshotFixture.timber_items.find((item) => item.tag_number === '7')!,
      id: `many-${index}`,
      tag_number: String(200 + index),
    }))
    await page.route('**/api/insights/snapshot', (route) =>
      route.fulfill({
        json: { ...snapshotFixture, timber_items: [...snapshotFixture.timber_items, ...stems] },
      }),
    )
    await page.goto('/insights/stems')
    await signIn(page, 'K7QM4XHT9RDP')
    await expect(tags(page)).toHaveCount(64)
  }
  const sideways = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  const top = (locator: Locator) =>
    locator.evaluate((element) => element.getBoundingClientRect().top)
  const bottom = (locator: Locator) =>
    locator.evaluate((element) => element.getBoundingClientRect().bottom)
  const left = (locator: Locator) =>
    locator.evaluate((element) => element.getBoundingClientRect().left)

  test('filters through the drop-downs of the columns: ticks, chips, back button, link, reset', async ({
    page,
  }) => {
    await withFilterRow(page)
    await page.goto('/insights/stems')
    await signIn(page, 'K7QM4XHT9RDP')
    await expect(tags(page)).toHaveCount(4)
    const chips = page.getByRole('list', { name: 'Aktive Filter', exact: true })
    await expect(chips).toHaveCount(0)

    // one button per filterable column behind the field "Kennung"; "Filter zurücksetzen" is not there without a filter
    const holzart = filterButton(page, 'Holzart')
    await expect(
      page.getByRole('button', { name: 'Filter zurücksetzen', exact: true }),
    ).toHaveCount(0)
    await expect(bar(page).getByRole('button', { name: 'Stamm', exact: true })).toHaveCount(0)

    await holzart.click()
    const popup = page.getByRole('dialog', { name: filterName('Holzart'), exact: true })
    await popup.getByLabel('Traubeneiche').check()
    await expect(page).toHaveURL(/\?Holzart=Traubeneiche$/)
    await expect(page.getByText('1 von 4 Stämmen')).toBeVisible()
    await expect(tags(page)).toHaveText(['01500'])
    await expect(
      chips.getByRole('button', { name: 'Holzart: Traubeneiche', exact: true }),
    ).toBeVisible()
    await expect(holzart).toHaveText(/Holzart\s*1/)

    await popup.getByLabel('Nicht erfasst').check()
    await expect(tags(page)).toHaveText(['00007', '01500', 'ohne Kennung'])
    await expect(
      chips.getByRole('button', { name: 'Holzart: Traubeneiche, Nicht erfasst', exact: true }),
    ).toBeVisible()
    await expect(holzart).toHaveText(/Holzart\s*2/)

    // Escape closes and returns the focus; the back button goes back one filter at a time
    await page.keyboard.press('Escape')
    await expect(popup).toBeHidden()
    await expect(holzart).toBeFocused()
    await page.goBack()
    await expect(tags(page)).toHaveText(['01500'])
    await page.goForward()
    await expect(tags(page)).toHaveCount(3)

    // together with the Kennung (and), and the whole view comes back from the link
    await page.getByRole('textbox', { name: 'Kennung', exact: true }).fill('1-200')
    await expect(tags(page)).toHaveText(['00007'])
    await expect(chips.getByRole('button')).toHaveCount(4)
    const link = page.url()
    const fresh = await page.context().newPage()
    await fakeApi(fresh)
    await fresh.goto(link)
    await signIn(fresh, 'K7QM4XHT9RDP')
    await expect(fresh.locator('tbody th')).toHaveText(['00007'])
    await expect(
      fresh.getByRole('button', { name: 'Holzart: Traubeneiche, Nicht erfasst', exact: true }),
    ).toBeVisible()
    await expect(fresh.getByRole('button', { name: 'Kennung: 1-200', exact: true })).toBeVisible()
    await fresh.close()

    // a chip opens its filter, the cross removes only this filter
    await chips
      .getByRole('button', { name: 'Holzart: Traubeneiche, Nicht erfasst', exact: true })
      .click()
    await expect(popup).toBeVisible()
    await popup.getByLabel('Traubeneiche').uncheck()
    await expect(
      chips.getByRole('button', { name: 'Holzart: Nicht erfasst', exact: true }),
    ).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Filter Holzart entfernen', exact: true }).click()
    await expect(page).not.toHaveURL(/Holzart/)
    await expect(page).toHaveURL(/tags=1-200/)
    // no chip follows, so the focus goes to the button of the filter
    await expect(holzart).toBeFocused()

    // reset clears the Kennung and all filters
    await holzart.click()
    await popup.getByLabel('Stieleiche').check()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Filter zurücksetzen', exact: true }).click()
    await expect(page).toHaveURL(/\/insights\/stems$/)
    await expect(tags(page)).toHaveCount(4)
    await expect(page.getByRole('textbox', { name: 'Kennung', exact: true })).toHaveValue('')
  })

  test('searches a text while typing, takes a range and opens the filters by keyboard', async ({
    page,
  }) => {
    await withFilterRow(page)
    await page.goto('/insights/stems')
    await signIn(page, 'K7QM4XHT9RDP')

    await filterButton(page, 'Notiz').focus()
    await page.keyboard.press('Enter')
    const popup = page.getByRole('dialog', { name: filterName('Notiz'), exact: true })
    await expect(popup).toBeVisible()
    await popup.getByRole('textbox', { name: 'Suchtext', exact: true }).fill('drehwuchs')
    await expect(page).toHaveURL(/contains:drehwuchs/)
    await expect(
      page.getByRole('button', { name: 'Notiz: enthält drehwuchs', exact: true }),
    ).toBeVisible()
    await expect(tags(page)).toHaveText(['00104'])
    await page.keyboard.press('Escape')
    await expect(filterButton(page, 'Notiz')).toBeFocused()

    await filterButton(page, 'Holzfeuchte').click()
    const range = page.getByRole('dialog', { name: filterName('Holzfeuchte'), exact: true })
    await range.getByLabel('Von').fill('40')
    await range.getByLabel('Von').press('Enter')
    await expect(
      page.getByRole('button', { name: 'Holzfeuchte: ab 40 %', exact: true }),
    ).toBeVisible()
    await expect(page).toHaveURL(/=40~(&|$)/)
    await range.getByLabel('Von').fill('90')
    await range.getByLabel('Von').press('Enter')
    await expect(page.getByText('Keine Ergebnisse weit und breit gefunden.')).toBeVisible()
  })

  test('keeps the bar above "Waldesruh" with 0 of N and the chips, and removing the chip brings the table back', async ({
    page,
  }) => {
    await page.goto('/insights/stems?tags=300-400')
    await signIn(page, 'K7QM4XHT9RDP')
    await expect(page.getByRole('heading', { name: 'Waldesruh', exact: true })).toBeVisible()
    const bar = resultsBar(page)
    await expect(bar.getByText('0 von 4 Stämmen')).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Tabelle nach rechts scrollen', exact: true }),
    ).toHaveCount(0)
    expect(await bottom(bar)).toBeLessThanOrEqual(
      await top(page.getByRole('heading', { name: 'Waldesruh', exact: true })),
    )

    await bar.getByRole('button', { name: 'Filter Kennung entfernen', exact: true }).click()
    await expect(tags(page)).toHaveCount(4)
    await expect(page.getByText('4 Stämme', { exact: true })).toBeVisible()
  })

  test('finds the stem of a beam tag, and offers no "Nicht erfasst" for "Geändert"', async ({
    page,
  }) => {
    await withFilterRow(page)
    await page.goto('/insights/stems')
    await signIn(page, 'K7QM4XHT9RDP')
    await page.getByRole('textbox', { name: 'Kennung', exact: true }).fill('104-a')
    await expect(tags(page)).toHaveText(['00104'])
    await expect(page.getByRole('button', { name: 'Kennung: 104-a', exact: true })).toBeVisible()
    await page.getByRole('textbox', { name: 'Kennung', exact: true }).fill('104-d')
    await expect(page.getByRole('heading', { name: 'Waldesruh', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Filter Kennung entfernen', exact: true }).click()

    await filterButton(page, 'Geändert').click()
    const popup = page.getByRole('dialog', { name: filterName('Geändert'), exact: true })
    await expect(popup.getByLabel('Von')).toBeVisible()
    await expect(popup.getByText('Nicht erfasst')).toHaveCount(0)
  })

  test('has "Filter zurücksetzen" in the results bar left of the arrows, clears everything and does not scroll the page', async ({
    page,
    isMobile,
  }) => {
    // eslint-disable-next-line playwright/no-skipped-test
    test.skip(isMobile, 'a phone pans instead of scrolling the window, the arrows are not there')
    await openLong(page, { width: 900, height: 700 })
    const link = page.getByRole('button', { name: 'Filter zurücksetzen', exact: true })
    await expect(link).toHaveCount(0)

    // only stems come back that sort after the ones shown, so nothing above moves
    await page.goto('/insights/stems?tags=1-1999')
    await expect(link).toBeVisible()
    const arrows = (await page
      .getByRole('button', { name: 'Tabelle nach rechts scrollen', exact: true })
      .boundingBox())!
    const box = (await link.boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(arrows.x)
    expect(Math.abs(box.y + box.height / 2 - (arrows.y + arrows.height / 2))).toBeLessThan(2)

    // scrolled down, the button is in view; a click clears all filters and the page stays where it is
    await page.evaluate(() => window.scrollTo(0, 800))
    await expect(link).toBeInViewport()
    await link.click()
    await expect(page).toHaveURL(/\/insights\/stems$/)
    await expect(page.getByRole('textbox', { name: 'Kennung', exact: true })).toBeFocused()
    expect(await page.evaluate(() => window.scrollY)).toBe(800)
    await expect(link).toHaveCount(0)
  })

  test('keeps the results bar as low as with one chip while the chips fill two lines, and grows with the third', async ({
    page,
    isMobile,
  }) => {
    // eslint-disable-next-line playwright/no-skipped-test
    test.skip(isMobile, 'the emulated phone widens the window to the table, the bar never wraps')
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/insights/stems')
    await signIn(page, 'K7QM4XHT9RDP')
    const id = (name: string) => snapshotFixture.attributes.find((a) => a.name === name)!.id
    const filters = [
      'tags=1-1999',
      `f.${id('Holzart')}=none`,
      `f.${id('Fälldatum')}=2026-10`,
      `f.${id('Lieferdatum')}=2026-01-01~2026-12-31`,
      `f.${id('Lagerplatz')}=none`,
      `f.${id('Gesägt')}=yes`,
      `f.${id('Holzfeuchte')}=10~90`,
      `f.${id('Notiz')}=has`,
      `f.${id('Fotos')}=has`,
      `f.beams=0~9`,
      'f.changed=2026-01-01~',
    ]
    const bar = resultsBar(page)
    const heights: number[] = []
    const lines: number[] = []
    for (const count of [1, 6, 8, 11]) {
      await page.goto(`/insights/stems?${filters.slice(0, count).join('&')}`)
      await expect(page.getByRole('list', { name: 'Aktive Filter', exact: true })).toBeVisible()
      heights.push((await bar.boundingBox())!.height)
      lines.push(
        (await page.getByRole('list', { name: 'Aktive Filter', exact: true }).boundingBox())!
          .height,
      )
    }
    // one chip: 60 px; two lines of chips: the same, the arrows and the button stay in the middle; more lines: the bar grows
    expect(heights[0]).toBe(60)
    expect(lines.filter((height) => height > 30 && height < 60).length).toBeGreaterThan(0)
    expect(heights.filter((_, index) => lines[index] < 60).every((height) => height === 60)).toBe(
      true,
    )
    expect(heights.filter((_, index) => lines[index] >= 60).every((height) => height > 60)).toBe(
      true,
    )
    // text, button and chips are centered vertically in the bar
    const barBox = (await bar.boundingBox())!
    const text = (await bar.getByText(/von 4 Stämmen/).boundingBox())!
    const link = (await bar
      .getByRole('button', { name: 'Filter zurücksetzen', exact: true })
      .boundingBox())!
    for (const box of [text, link]) {
      expect(Math.abs(box.y + box.height / 2 - (barBox.y + barBox.height / 2))).toBeLessThan(2)
    }
  })

  test('picks the days of "Geändert" with the date pickers; an old link and a reload keep them', async ({
    page,
  }) => {
    await withFilterRow(page)
    await page.goto('/insights/stems')
    await signIn(page, 'K7QM4XHT9RDP')
    await filterButton(page, 'Geändert').click()
    const popup = page.getByRole('dialog', { name: filterName('Geändert'), exact: true })
    const from = popup.getByLabel('Von')
    const to = popup.getByLabel('Bis')
    await expect(from).toHaveAttribute('type', 'date')
    await expect(to).toHaveAttribute('type', 'date')

    await from.fill('2026-10-31')
    await expect(page).toHaveURL(/Ge%C3%A4ndert=2026-10-31~$/)
    await expect(
      page.getByRole('button', { name: 'Geändert: ab 31.10.2026', exact: true }),
    ).toBeVisible()
    await expect(tags(page)).toHaveText(['00104'])
    await to.fill('2026-10-31')
    await expect(page).toHaveURL(/Ge%C3%A4ndert=2026-10-31~2026-10-31$/)
    await expect(
      page.getByRole('button', { name: 'Geändert: 31.10.2026–31.10.2026', exact: true }),
    ).toBeVisible()

    await page.reload()
    await filterButton(page, 'Geändert').click()
    await expect(from).toHaveValue('2026-10-31')
    await expect(to).toHaveValue('2026-10-31')
    await expect(
      page.getByRole('button', { name: 'Geändert: 31.10.2026–31.10.2026', exact: true }),
    ).toBeVisible()

    // the field cleared again (a half-typed date is no value): no filter on this side, and without both no chip
    await from.fill('')
    await to.fill('')
    await expect(page).not.toHaveURL(/Ge%C3%A4ndert/)
    await expect(page.getByRole('button', { name: /^Geändert:/, exact: true })).toHaveCount(0)

    // an old link still works
    await page.goto('/insights/stems?f.changed=2026-10-01~2026-12-31')
    await expect(
      page.getByRole('button', { name: 'Geändert: 01.10.2026–31.12.2026', exact: true }),
    ).toBeVisible()
  })

  test('keeps the drop-downs inside a narrow window', async ({ page }) => {
    // Tall enough for the filter buttons: the emulated phone misplaces a click after scrolling down to one.
    await page.setViewportSize({ width: 640, height: 800 })
    await page.goto('/insights/stems')
    await signIn(page, 'K7QM4XHT9RDP')
    for (const name of ['Holzart', 'Geändert']) {
      await filterButton(page, name).click()
      const box = (await page
        .getByRole('dialog', { name: filterName(name), exact: true })
        .boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(640)
      await page.keyboard.press('Escape')
    }
  })

  test('keeps the chips in view while scrolling, and no focused element under the bar when it has two lines', async ({
    page,
    isMobile,
  }) => {
    // eslint-disable-next-line playwright/no-skipped-test
    test.skip(isMobile, 'the emulated phone widens the window to the table, the bar never wraps')
    await openLong(page, { width: 640, height: 700 })
    // enough filters for a second line of chips
    const id = (name: string) => snapshotFixture.attributes.find((a) => a.name === name)!.id
    await page.goto(
      `/insights/stems?tags=1-1999&f.${id('Holzart')}=none&f.${id('Gesägt')}=yes,no,none&f.${id('Notiz')}=none`,
    )
    const bar = resultsBar(page)
    await expect(page.getByRole('list', { name: 'Aktive Filter', exact: true })).toBeVisible()
    expect((await bar.boundingBox())!.height).toBeGreaterThan(80)
    await page.evaluate(() => window.scrollTo(0, 900))
    await expect(page.getByRole('list', { name: 'Aktive Filter', exact: true })).toBeInViewport()
    await expect(bar).toBeInViewport()

    // a link in the table, focused by keyboard, lies below the bar even though it has two lines
    // a row far down the list (the 31st): the order is the point, so it is found by position
    await tags(page).nth(30).getByRole('link').focus()
    const link = (await tags(page).nth(30).getByRole('link').boundingBox())!
    const barBox = (await bar.boundingBox())!
    expect(link.y).toBeGreaterThanOrEqual(barBox.y + barBox.height)
  })

  for (const [width, height] of [
    [1280, 700],
    [400, 800],
  ]) {
    test(`keeps the table head right under the bar while scrolling down, at ${width}px`, async ({
      page,
    }) => {
      await openLong(page, { width, height })
      const bar = resultsBar(page)
      const head = page.getByRole('columnheader', { name: 'Stamm', exact: true })
      const stuck = await bottom(page.getByRole('banner'))

      for (const y of [900, 1500, 2500]) {
        await page.evaluate((to) => window.scrollTo(0, to), y)
        await expect(head).toBeInViewport()
        expect(await top(bar)).toBe(stuck)
        // 1 px: the head sits exactly on the lower edge of the bar
        expect(Math.abs((await top(head)) - (await bottom(bar)))).toBeLessThan(1)
        await expect(bar.getByText('64 Stämme')).toBeVisible()
      }
    })
  }

  test('lets the header scroll away in a short window: bar and head at the top, sticky header again when the phone is turned', async ({
    page,
  }) => {
    await openLong(page, { width: 844, height: 390 })
    const banner = page.getByRole('banner')
    const bar = resultsBar(page)
    const head = page.getByRole('columnheader', { name: 'Stamm', exact: true })
    const toTop = page.getByRole('button', { name: 'Nach oben scrollen', exact: true })
    const scrollTo = (y: number) =>
      page.evaluate(
        (to) =>
          new Promise((done) => {
            window.scrollTo(0, to)
            requestAnimationFrame(() => requestAnimationFrame(done))
          }),
        y,
      )

    await scrollTo(1500)
    await scrollTo(1400)
    await expect(banner).not.toBeInViewport()
    expect(await top(bar)).toBe(0)
    expect(Math.abs((await top(head)) - (await bottom(bar)))).toBeLessThan(1)
    await expect(toTop).toBeVisible()

    await page.setViewportSize({ width: 390, height: 844 })
    await scrollTo(1500)
    await scrollTo(1400)
    expect(await top(banner)).toBe(0)
    expect(await top(bar)).toBe(await bottom(banner))
    expect(Math.abs((await top(head)) - (await bottom(bar)))).toBeLessThan(1)
    await expect(toTop).toBeHidden()
  })

  // A phone widens the layout viewport to the content and pans the visual one: window.scrollTo has no effect there, so what sticks
  // to the left edge can only be checked in the desktop browser (and by hand on the phone).
  test.describe('scrolled sideways', () => {
    // eslint-disable-next-line playwright/no-skipped-test
    test.skip(({ isMobile }) => isMobile, 'a phone pans instead of scrolling the window')

    test('scrolls the page sideways, not a box: header, bar and filter stay, the stem column sits at the edge', async ({
      page,
    }) => {
      await openLong(page, { width: 1024, height: 700 })
      expect(await sideways(page)).toBeGreaterThan(0)

      const fixed = [
        page.getByRole('banner'),
        page.getByRole('heading', { level: 1 }),
        page.getByRole('textbox', { name: 'Kennung', exact: true }),
        resultsBar(page),
        ...['Alexander Summa', 'Impressum', 'Datenschutzerklärung'].map((name) =>
          page.getByRole('contentinfo').getByRole('link', { name, exact: true }),
        ),
      ]
      const placed = async () =>
        Promise.all(
          fixed.map(async (locator) => {
            const box = (await locator.boundingBox())!
            // whole pixels: the scroll position is fractional on some screens
            return [Math.round(box.x) + 0, Math.round(box.y), Math.round(box.width)]
          }),
        )
      const before = await placed()
      await page.evaluate(() => window.scrollTo(300, 0))
      expect(await page.evaluate(() => window.scrollX)).toBeGreaterThan(100)
      expect(await placed()).toEqual(before)

      // the first column sticks to the edge of the window, in the head and in the rows
      expect(await left(page.getByRole('columnheader', { name: 'Stamm', exact: true }))).toBe(0)
      // the second row: any row of the list will do
      expect(await left(tags(page).nth(1))).toBe(0)
      await expect(tags(page).nth(1)).toBeInViewport()

      // nothing around the table scrolls by itself
      const scrollers = await page.locator('table').evaluate((table) => {
        const found: string[] = []
        for (let element = table.parentElement; element; element = element.parentElement) {
          const { overflowX, overflowY } = getComputedStyle(element)
          if (overflowX !== 'visible' || overflowY !== 'visible') found.push(element.tagName)
        }
        return found
      })
      expect(scrollers).toEqual([])
    })

    test('the arrows scroll the page and are disabled at the ends', async ({ page }) => {
      await openLong(page, { width: 1024, height: 700 })
      const next = page.getByRole('button', { name: 'Tabelle nach rechts scrollen', exact: true })
      const back = page.getByRole('button', { name: 'Tabelle nach links scrollen', exact: true })
      await expect(back).toBeDisabled()

      await next.click()
      await expect.poll(() => page.evaluate(() => window.scrollX)).toBeGreaterThan(100)
      await expect(back).toBeEnabled()

      await page.evaluate(() => window.scrollTo(document.documentElement.scrollWidth, 0))
      await expect(next).toBeDisabled()
      await back.click()
      await expect.poll(() => page.evaluate(() => window.scrollX)).toBeGreaterThan(0)
    })

    test('a link focused by keyboard lies clear of header, bar, table head and the stem column', async ({
      page,
    }) => {
      await openLong(page, { width: 1024, height: 700 })
      const head = page.getByRole('columnheader', { name: 'Stamm', exact: true })

      // a row far down the list (the 41st)
      await tags(page).nth(40).getByRole('link').focus()
      const row = await tags(page).nth(40).getByRole('link').boundingBox()
      expect(row!.y).toBeGreaterThan(await bottom(head))

      // a head button far to the right is not left under the stem column
      await page.evaluate(() => window.scrollTo(0, 0))
      await headButton(page, 'Geändert').focus()
      const button = (await headButton(page, 'Geändert').boundingBox())!
      expect(button.x).toBeGreaterThanOrEqual((await head.boundingBox())!.width)
      expect(await page.evaluate(() => window.scrollY)).toBe(0)

      // and one in a head that is stuck while the page is scrolled down
      await page.evaluate(() => window.scrollTo(0, 1500))
      await headButton(page, 'Balken').focus()
      await expect(headButton(page, 'Balken')).toBeInViewport()
      expect(await page.evaluate(() => window.scrollY)).toBe(1500)
    })
  })

  // The three widths of the card around the table (desktop): narrower than the column, wider than the column but inside the window,
  // wider than the window. The column content is at most 1216 px wide (1280 px minus the page margin of 32 px on both sides).
  const cardBox = async (page: Page) => (await page.locator('table >> xpath=..').boundingBox())!
  const radius = (page: Page, selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => getComputedStyle(element).borderTopLeftRadius)

  test('a table with little content fills the column, lines up with the bar and has round corners', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 2400, height: 800 })
    // without attributes there are only the columns "Stamm", "Balken" and "Geändert"
    await page.route('**/api/insights/snapshot', (route) =>
      route.fulfill({ json: { ...snapshotFixture, attributes: [] } }),
    )
    await page.goto('/insights/stems')
    await signIn(page, 'K7QM4XHT9RDP')
    await expect(tags(page)).toHaveCount(4)

    const bar = resultsBar(page).getByText('4 Stämme', { exact: true })
    const box = await cardBox(page)
    expect(box.width).toBeCloseTo(1216, 0)
    expect(Math.abs(box.x - (await left(bar)))).toBeLessThan(1)
    expect(await overflowWidth(page)).toBe(0)
    for (const name of ['Tabelle nach links scrollen', 'Tabelle nach rechts scrollen'])
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0)
    expect(await radius(page, 'table >> xpath=..')).toBe('12px')
  })

  test('a table wider than the column but inside the window is centered and round, without sideways scrolling', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 800 })
    await page.goto('/insights/stems')
    await signIn(page, 'K7QM4XHT9RDP')
    await expect(tags(page)).toHaveCount(4)
    const natural = (await cardBox(page)).width
    expect(natural).toBeGreaterThan(1216)

    await page.setViewportSize({ width: 2400, height: 800 })
    const box = await cardBox(page)
    // as wide as before (not stretched), wider than the column, and the same room on both sides
    expect(box.width).toBeCloseTo(natural, 0)
    expect(box.width).toBeLessThan(2400)
    expect(Math.abs(box.x - ((await pageWidth(page)) - box.x - box.width))).toBeLessThan(1)
    expect(await overflowWidth(page)).toBe(0)
    for (const name of ['Tabelle nach links scrollen', 'Tabelle nach rechts scrollen'])
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0)

    // a card around the table: radius, line and white ground; the table itself has neither border nor radius
    const card = page.locator('table >> xpath=..')
    await expect(card).toHaveCSS('border-top-left-radius', '12px')
    await expect(card).toHaveCSS('border-left-width', '1px')
    await expect(card).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await expect(page.locator('table')).toHaveCSS('border-top-width', '0px')
  })

  test('only the white edge of the card shows beside the head while it sticks under the bar', async ({
    page,
  }) => {
    await openLong(page, { width: 2400, height: 700 })
    await page.evaluate(() => window.scrollTo(0, 1500))
    const head = page.getByRole('columnheader', { name: 'Stamm', exact: true })
    await expect(head).toBeInViewport()

    const beside = await head.evaluate((element) => {
      const box = element.getBoundingClientRect()
      const card = element.closest('table')!.parentElement!
      // a point left of the head, in the row of the head and in the first rows under it
      return [10, 40, 100].map((below) => {
        const found = document.elementFromPoint(box.left - 2, box.top + below)
        return found === card
      })
    })
    expect(beside).toEqual([true, true, true])
    await expect(head).toHaveCSS('border-top-left-radius', '0px')
  })

  test('a table wider than the window starts at the left edge, ends flush at the right one and keeps its round corners', async ({
    page,
    isMobile,
  }) => {
    // the phone cannot scroll the window sideways (see above)
    // eslint-disable-next-line playwright/no-skipped-test
    test.skip(isMobile, 'a phone pans instead of scrolling the window')
    await page.setViewportSize({ width: 1100, height: 800 })
    await page.goto('/insights/stems')
    await signIn(page, 'K7QM4XHT9RDP')
    await expect(tags(page)).toHaveCount(4)

    expect(await sideways(page)).toBeGreaterThan(0)
    // no page background to the left of the card
    expect((await cardBox(page)).x).toBe(0)
    expect(await radius(page, 'table >> xpath=..')).toBe('12px')

    await page.evaluate(() => window.scrollTo(document.documentElement.scrollWidth, 0))
    const box = await cardBox(page)
    expect(Math.abs((await pageWidth(page)) - (box.x + box.width))).toBeLessThan(1)
  })

  test('keeps the page free of sideways scrolling when the list is empty or the filter unreadable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await page.goto('/insights/stems?tags=300-400')
    await signIn(page, 'K7QM4XHT9RDP')
    await expect(page.getByRole('heading', { name: 'Waldesruh', exact: true })).toBeVisible()
    expect(await overflowWidth(page)).toBe(0)
  })

  test('on a phone the page is wider than the window and the head stays under the bar', async ({
    page,
  }) => {
    await openLong(page, { width: 390, height: 800 })
    expect(await sideways(page)).toBeGreaterThan(0)
    await page.evaluate(() => window.scrollTo(0, 800))
    const bar = resultsBar(page)
    expect(
      Math.abs(
        (await top(page.getByRole('columnheader', { name: 'Stamm', exact: true }))) -
          (await bottom(bar)),
      ),
    ).toBeLessThan(1)
  })
})
