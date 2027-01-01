import { test, expect, type Locator } from '@playwright/test'
import { activityAnswer } from '../src/__tests__/fakeActivity'

import {
  fakeApi,
  signIn,
  pageWidth,
  overflowWidth,
  filterName,
  resultsBar,
  withFilterRow,
} from './helpers'

test.beforeEach(async ({ page }) => fakeApi(page))

test.describe('activity', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/insights/activity')
    await signIn(page, 'K7QM4XHT9RDP')
    await expect(page.locator('h1')).toHaveText('Aktivität')
  })

  test('shows the 31 October as entries per day with the number of entries', async ({ page }) => {
    await expect(page.getByText('6 Einträge', { exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Di, 03.11.2026', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Sa, 31.10.2026', exact: true })).toBeVisible()
    await expect(page.getByRole('article').filter({ hasText: 'Aaron Bauer' })).toBeVisible()
    await expect(page.getByText('11 Ereignisse')).toBeVisible()
    await expect(page.getByText('3 Balken angelegt')).toBeVisible()
    await expect(page.getByText('Gesägt – 1 Stamm')).toBeVisible()
    await expect(page.getByText('2 Stämme storniert')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Details', exact: true })).toHaveCount(0)
  })

  test('opens the details with keyboard or click and turns the chevron', async ({ page }) => {
    const card = page.getByRole('article').filter({ hasText: 'Aaron Bauer' })
    const summary = card.locator('summary')
    const details = card.locator('details')
    const chevron = summary.locator('svg')
    await expect(details).not.toHaveAttribute('open', '')
    await expect(summary).toHaveText(/Details anzeigen/)
    await expect(summary.getByText('Details ausblenden')).toBeHidden()

    await summary.focus()
    await page.keyboard.press('Enter')
    await expect(details).toHaveAttribute('open', '')
    await expect(summary.getByText('Details ausblenden')).toBeVisible()
    await expect(chevron).toHaveCSS('rotate', '180deg')
    await expect(card.getByText('00104-C')).toBeVisible()
    await expect(card.getByRole('term').filter({ hasText: /^Notiz$/ })).toBeVisible()
    await expect(card.getByText('105x145')).toBeVisible()

    await summary.click()
    await expect(details).not.toHaveAttribute('open', '')
  })

  test('puts the names and the values of all detail cards on the same edges, 2fr | 3fr', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 800 })
    const summaries = page.getByText('Details anzeigen')
    for (let i = (await summaries.count()) - 1; i >= 0; i--) await summaries.nth(i).click()
    const lists = page.locator('dl')
    expect(await lists.count()).toBeGreaterThan(1)
    const columns = await lists.evaluateAll((all) =>
      all.map((list) => {
        const box = (element: Element) => element.getBoundingClientRect()
        const list0 = box(list)
        // the card's padding sits on the rows, not on the list
        const padding = parseFloat(getComputedStyle(list.firstElementChild!).paddingLeft)
        const dt = [...list.querySelectorAll('dt')].map((dt) => box(dt))
        const dd = [...list.querySelectorAll('dd')].map((dd) => box(dd))
        return {
          inner: list0.width - 2 * padding,
          dtLeft: new Set(dt.map((rect) => Math.round(rect.left))).size,
          ddLeft: new Set(dd.map((rect) => Math.round(rect.left))).size,
          ddOffset: dd[0].left - dt[0].left,
          dtWidth: dt[0].width,
          ddRight: Math.max(...dd.map((rect) => rect.right)) - list0.right,
        }
      }),
    )
    for (const column of columns) {
      // one edge per column; the name column takes 2/5 of the width without the 16 px gap, the values end inside the card
      expect(column.dtLeft).toBe(1)
      expect(column.ddLeft).toBe(1)
      expect(column.dtWidth).toBeCloseTo(((column.inner - 16) * 2) / 5, 0)
      expect(column.ddOffset).toBeCloseTo(column.dtWidth + 16, 0)
      expect(column.ddRight).toBeLessThanOrEqual(1)
    }
    // all cards have the same width, so the edges of different cards agree too
    expect(new Set(columns.map((column) => Math.round(column.dtWidth))).size).toBe(1)
  })

  test('puts the details link in the middle of the right half, level with the name', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 800 })
    const card = page.getByRole('article').filter({ hasText: 'Aaron Bauer' })
    const box = (await card.boundingBox())!
    const summary = (await card.locator('summary').boundingBox())!
    const name = (await card.getByText('Aaron Bauer', { exact: true }).boundingBox())!

    const rightHalf = box.x + box.width / 2
    const center = summary.x + summary.width / 2
    expect(center).toBeGreaterThan(rightHalf)
    expect(Math.abs(center - (rightHalf + box.width / 2 / 2))).toBeLessThan(40)
    expect(Math.abs(summary.y + summary.height / 2 - (name.y + name.height / 2))).toBeLessThan(3)
  })

  test('stacks the details under the bullet points on a narrow screen', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 800 })
    const card = page.getByRole('article').filter({ hasText: 'Aaron Bauer' })
    const summary = (await card.locator('summary').boundingBox())!
    const list = (await card.locator('ul').boundingBox())!
    expect(summary.y).toBeGreaterThan(list.y + list.height)
    expect(Math.abs(summary.x - list.x)).toBeLessThan(25)
  })

  test('searches while typing without Enter, and the cross clears field and filter', async ({
    page,
  }) => {
    await withFilterRow(page)
    const field = page.getByLabel('Kennung', { exact: true })
    const clear = page.getByRole('button', { name: 'Kennung leeren', exact: true })
    await expect(clear).toHaveCount(0)

    await field.pressSequentially('128')
    await expect(page).toHaveURL(/tags=128/)
    await expect(page.getByText('1 von 6 Einträgen', { exact: true })).toBeVisible()
    await expect(field).toBeFocused()

    // the touch target is at least 44 x 44 px
    const box = (await clear.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)

    await clear.focus()
    await page.keyboard.press('Enter')
    await expect(page).not.toHaveURL(/tags=/)
    await expect(field).toHaveValue('')
    await expect(field).toBeFocused()
    await expect(clear).toHaveCount(0)
    await expect(page.getByText('6 Einträge', { exact: true })).toBeVisible()
  })

  test('shows the saw blade on the grey page while loading and keeps the filters', async ({
    page,
  }) => {
    await withFilterRow(page)
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/api/insights/activity*', async (route) => {
      await held
      await route.fallback()
    })
    await page.getByLabel('Kennung', { exact: true }).fill('128')
    await page.getByLabel('Kennung', { exact: true }).press('Enter')

    const card = page.getByRole('status')
    await expect(card.getByRole('heading', { name: 'Einen Moment …', exact: true })).toBeVisible()
    await expect(card.getByText('Inhalt wird zurechtgesägt')).toBeVisible()
    await expect(card).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await expect(card).toHaveCSS('border-top-width', '0px')
    await expect(card.locator('svg g')).not.toHaveCSS('animation-name', 'none')
    await expect(card.locator('h2')).toHaveCSS('font-size', '26px')
    await expect(page.getByLabel('Kennung', { exact: true })).toHaveCSS(
      'background-color',
      'rgb(255, 255, 255)',
    )
    await expect(page.getByRole('button', { name: 'Zeitraum', exact: true })).toHaveCSS(
      'background-color',
      'rgba(0, 0, 0, 0)',
    )
    await expect(page.getByLabel('Kennung', { exact: true })).toBeVisible()
    release()
    await expect(page.getByText('1 von 6 Einträgen', { exact: true })).toBeVisible()
  })

  test('does not rotate the saw blade with reduced motion', async ({ page }) => {
    await withFilterRow(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.route('**/api/insights/activity*', () => new Promise(() => {}))
    await page.getByLabel('Kennung', { exact: true }).fill('128')
    await page.getByLabel('Kennung', { exact: true }).press('Enter')
    await expect(page.getByRole('status').locator('svg g')).toHaveCSS('animation-name', 'none')
  })

  test('shows "Waldesruh" for a filter nobody understands', async ({ page }) => {
    await withFilterRow(page)
    await page.getByLabel('Kennung', { exact: true }).fill('abc')
    await page.getByLabel('Kennung', { exact: true }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Waldesruh', exact: true })).toBeVisible()
    await expect(page.getByText('Keine Ergebnisse weit und breit gefunden.')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)

    // the bar stays above it with the one button
    await expect(
      page.getByRole('button', { name: 'Filter zurücksetzen', exact: true }),
    ).toHaveCount(1)
    await expect(page.getByRole('status').getByRole('button')).toHaveCount(0)
    await page.getByRole('button', { name: 'Filter zurücksetzen', exact: true }).click()
    await expect(page).not.toHaveURL(/tags=/)
    await expect(page.getByText('6 Einträge', { exact: true })).toBeVisible()
  })

  test('loads older entries by whole days and then hides the button', async ({ page }) => {
    await page.route('**/api/insights/activity*', (route) => {
      const answer = activityAnswer(new URL(route.request().url()).searchParams, 4)
      return route.fulfill({ json: answer })
    })
    await page.reload()
    // the first page ends inside the 31 October, which is therefore held back until it is complete
    await expect(page.getByRole('time')).toHaveCount(1)
    await expect(page.getByRole('heading', { name: 'Sa, 31.10.2026', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Ältere laden', exact: true }).click()
    await expect(page.getByRole('time')).toHaveCount(6)
    await expect(page.getByRole('heading', { name: 'Sa, 31.10.2026', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ältere laden', exact: true })).toHaveCount(0)
  })

  for (const [width, height] of [
    [1280, 700],
    [400, 800],
  ]) {
    test(`keeps the number of entries in view while scrolling, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      // 12 days with one entry each, and more on the server, so that "Ältere laden" is there
      await page.route('**/api/insights/activity*', (route) => {
        const base = activityAnswer(new URLSearchParams())!
        const entries = Array.from({ length: 12 }, (_, day) => ({
          ...base.entries[0],
          id: `00000000-0000-7000-8000-0000000001${String(day).padStart(2, '0')}`,
          received_at: `2026-10-${String(30 - day).padStart(2, '0')}T12:00:00.000Z`,
        }))
        return route.fulfill({
          json: {
            ...base,
            entries,
            next_cursor: '12',
            totals: { ...base.totals, entries: 40 },
            entries_unfiltered: 40,
          },
        })
      })
      await page.reload()
      const bar = resultsBar(page)
      const top = (locator: Locator) =>
        locator.evaluate((element) => element.getBoundingClientRect().top)
      const stuck = await page
        .getByRole('banner')
        .evaluate((element) => element.getBoundingClientRect().bottom)

      for (const y of [1000, 1800, 3000]) {
        await page.evaluate((to) => window.scrollTo(0, to), y)
        await expect(bar.getByText('40 Einträge')).toBeInViewport()
        expect(await top(bar)).toBe(stuck)
        // as wide as the window, so that no card shows at its sides
        expect((await bar.boundingBox())!.width).toBe(await pageWidth(page))
      }

      // a button focused by keyboard lies clear of the bar
      await page.evaluate(() => window.scrollTo(0, 0))
      const more = page.getByRole('button', { name: 'Ältere laden', exact: true })
      await more.focus()
      await expect(more).toBeInViewport()
      const barBottom = (await bar.boundingBox())!.y + (await bar.boundingBox())!.height
      expect((await more.boundingBox())!.y).toBeGreaterThanOrEqual(barBottom)
    })
  }

  test('keeps the bar above "Waldesruh" with 0 of N and the chips, and removing the chip brings the list back', async ({
    page,
  }) => {
    await page.goto('/insights/activity?tags=999')
    await expect(page.getByRole('heading', { name: 'Waldesruh', exact: true })).toBeVisible()
    const bar = resultsBar(page)
    await expect(bar.getByText('0 von 6 Einträgen')).toBeVisible()
    await expect(bar.getByRole('button', { name: 'Kennung: 999', exact: true })).toBeVisible()
    // the card does not slide under the bar
    expect(await bar.evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(
      await page.getByRole('status').evaluate((e) => e.getBoundingClientRect().top),
    )

    await bar.getByRole('button', { name: 'Filter Kennung entfernen', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Waldesruh', exact: true })).toHaveCount(0)
    await expect(page.getByText('6 Einträge', { exact: true })).toBeVisible()
  })

  test('filters by a beam tag and by two people at once', async ({ page }) => {
    await withFilterRow(page)
    await page.getByLabel('Kennung', { exact: true }).fill('104-a')
    await expect(page).toHaveURL(/tags=104-a/)
    await expect(page.getByRole('button', { name: 'Kennung: 104-a', exact: true })).toBeVisible()
    await expect(page.getByText('1 von 6 Einträgen', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Filter Kennung entfernen', exact: true }).click()
    await expect(page.getByText('6 Einträge', { exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Person', exact: true }).click()
    const people = page.getByRole('dialog', { name: filterName('Person'), exact: true })
    await expect(people.getByLabel('Alle')).toHaveCount(0)
    await people.getByLabel('Mara Vogel').check()
    await people.getByLabel('Aaron Bauer').check()
    await expect(page).toHaveURL(/user=[0-9a-f-]+,[0-9a-f-]+/)
    await expect(page.locator('[data-filter="user"]')).toHaveText(/Person\s*2/)
    await expect(
      page.getByRole('button', { name: 'Person: Aaron Bauer, Mara Vogel', exact: true }),
    ).toBeVisible()
    await expect(page.getByRole('article').filter({ hasText: 'Mara Vogel' }).first()).toBeVisible()
    await expect(page.getByRole('article').filter({ hasText: 'Aaron Bauer' }).first()).toBeVisible()
    await expect(page.getByRole('article').filter({ hasText: 'Sägewerk' })).toHaveCount(0)

    await page.reload()
    await expect(
      page.getByRole('button', { name: 'Person: Aaron Bauer, Mara Vogel', exact: true }),
    ).toBeVisible()
  })

  test('keeps the filter in the URL through a reload and the back button', async ({ page }) => {
    await withFilterRow(page)
    await page.getByLabel('Kennung', { exact: true }).fill('128')
    await page.getByLabel('Kennung', { exact: true }).press('Enter')
    await page.getByRole('button', { name: 'Person', exact: true }).click()
    await page
      .getByRole('dialog', { name: filterName('Person'), exact: true })
      .getByLabel('Mara Vogel')
      .check()
    await expect(page).toHaveURL(/tags=128/)
    await expect(page).toHaveURL(/user=/)
    await expect(page.getByText('1 von 6 Einträgen', { exact: true })).toBeVisible()

    await page.reload()
    await expect(page.getByLabel('Kennung', { exact: true })).toHaveValue('128')
    await expect(
      page.getByRole('button', { name: 'Person: Mara Vogel', exact: true }),
    ).toBeVisible()
    await expect(page.getByRole('listitem').filter({ hasText: /^2 Fotos$/ })).toBeVisible()
    await expect(page.getByRole('article').filter({ hasText: 'Aaron Bauer' })).toHaveCount(0)

    await page.goBack()
    await expect(page).not.toHaveURL(/user=/)
    await page.goBack()
    await expect(page.getByText('6 Einträge')).toBeVisible()
  })

  test('filters by period and person in drop-downs and shows them as chips that open and remove them', async ({
    page,
  }) => {
    // The chip of the period shows the year only outside the current one.
    await page.clock.setFixedTime('2026-11-09T12:00:00Z')
    await withFilterRow(page)
    const chips = page.getByRole('list', { name: 'Aktive Filter', exact: true })
    await expect(chips).toHaveCount(0)

    await page.getByRole('button', { name: 'Zeitraum', exact: true }).click()
    const period = page.getByRole('dialog', { name: filterName('Zeitraum'), exact: true })
    await period.getByLabel('Von').fill('2026-10-31')
    await expect(page).toHaveURL(/from=2026-10-31/)
    await period.getByLabel('Bis').fill('2026-11-03')
    await expect(page).toHaveURL(/to=2026-11-03/)
    await page.keyboard.press('Escape')
    await expect(period).toBeHidden()
    await expect(page.getByRole('button', { name: 'Zeitraum', exact: true })).toBeFocused()

    await page.getByRole('button', { name: 'Person', exact: true }).click()
    await page
      .getByRole('dialog', { name: filterName('Person'), exact: true })
      .getByLabel('Mara Vogel')
      .check()
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/user=/)

    await expect(
      chips.getByRole('button', { name: 'Zeitraum: 31.10.–03.11.', exact: true }),
    ).toBeVisible()
    await expect(
      chips.getByRole('button', { name: 'Person: Mara Vogel', exact: true }),
    ).toBeVisible()

    // the chip opens its filter again
    await chips.getByRole('button', { name: 'Zeitraum: 31.10.–03.11.', exact: true }).click()
    await expect(period).toBeVisible()
    await expect(period.getByLabel('Von')).toHaveValue('2026-10-31')
    await page.keyboard.press('Escape')

    // the cross removes the period as a whole and leaves the person; the focus moves on to the next chip
    await page.getByRole('button', { name: 'Filter Zeitraum entfernen', exact: true }).click()
    await expect(page).not.toHaveURL(/from=|to=/)
    await expect(page).toHaveURL(/user=/)
    await expect(
      page.getByRole('button', { name: 'Person: Mara Vogel', exact: true }),
    ).toBeFocused()
  })

  for (const width of [640, 1280]) {
    test(`keeps the drop-downs inside the window, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 })
      for (const name of ['Zeitraum', 'Person']) {
        await page.getByRole('button', { name, exact: true }).click()
        const box = (await page
          .getByRole('dialog', { name: filterName(name), exact: true })
          .boundingBox())!
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(width)
        // right under its button
        const button = (await page.getByRole('button', { name, exact: true }).boundingBox())!
        expect(box.y).toBeGreaterThanOrEqual(button.y + button.height)
        expect(box.y).toBeLessThan(button.y + button.height + 12)
        await page.keyboard.press('Escape')
      }
    })
  }

  test('shows "Waldesruh" for an empty result and clears the filter again', async ({ page }) => {
    await withFilterRow(page)
    await page.getByLabel('Kennung', { exact: true }).fill('999')
    await page.getByLabel('Kennung', { exact: true }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Waldesruh', exact: true })).toBeVisible()
    await expect(page.getByText('Keine Ergebnisse weit und breit gefunden.')).toBeVisible()

    await page.getByRole('button', { name: 'Filter zurücksetzen', exact: true }).click()
    await expect(page).not.toHaveURL(/tags=/)
    await expect(page.getByText('6 Einträge', { exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Waldesruh', exact: true })).toHaveCount(0)
  })

  test('has "Filter zurücksetzen" at the right end of the results bar only while a filter is set', async ({
    page,
  }) => {
    await withFilterRow(page)
    const link = page.getByRole('button', { name: 'Filter zurücksetzen', exact: true })
    await expect(link).toHaveCount(0)

    await page.getByLabel('Kennung', { exact: true }).fill('128')
    await page.getByLabel('Kennung', { exact: true }).press('Enter')
    await expect(page.getByText('1 von 6 Einträgen', { exact: true })).toBeVisible()
    await expect(link).toBeVisible()
    const bar = (await resultsBar(page).boundingBox())!
    const box = (await link.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    // at the right edge of the column, in the bar
    expect(box.y).toBeGreaterThanOrEqual(bar.y)
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y + bar.height)
    expect(bar.x + bar.width - (box.x + box.width)).toBeGreaterThan(0)
    await expect(page.locator('form').getByText('Filter zurücksetzen')).toHaveCount(0)

    await link.click()
    await expect(page).not.toHaveURL(/tags=/)
    await expect(page.getByText('6 Einträge', { exact: true })).toBeVisible()
    await expect(page.getByLabel('Kennung', { exact: true })).toBeFocused()
    await expect(link).toHaveCount(0)
  })

  test('keeps the text column narrow', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 900 })
    const text = // the newest entry of one person, its bullet points sit in the text column
      page.getByRole('article').filter({ hasText: 'Alex Beispiel' }).first().getByRole('list')

    expect((await text.boundingBox())!.width).toBeLessThanOrEqual(760)
  })
})

for (const width of [1000, 390]) {
  test(`the open details do not scroll the page at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/insights/activity')
    await signIn(page, 'K7QM4XHT9RDP')
    // the entry with the most cards, so the widest content
    await page
      .getByRole('article')
      .filter({ hasText: 'Sägewerk Muster' })
      .getByText('Details anzeigen')
      .click()
    await expect(page.locator('details[open]')).toHaveCount(1)
    expect(await overflowWidth(page)).toBe(0)
  })
}
