import { test, expect, type Locator, type Page } from '@playwright/test'
import dashboardFixture from '@v29/shared/fixtures/dashboard-response.json' with { type: 'json' }

import { fakeApi, signIn } from './helpers'

test.beforeEach(async ({ page }) => fakeApi(page))

test.describe('dashboard: stems by diameter', () => {
  const card = (page: Page) =>
    page.getByRole('region', { name: 'Stämme nach Mittendurchmesser', exact: true })
  const diameters = (page: Page) => card(page).getByRole('rowheader')
  const header = (page: Page, name: string) =>
    card(page).getByRole('columnheader', { name, exact: true })

  test('sorts by every column, a click turns the direction, the row without diameter stays last', async ({
    page,
  }) => {
    await page.goto('/insights/')
    await signIn(page, 'K7QM4XHT9RDP')

    await expect(header(page, 'Durchmesser')).toHaveAttribute('aria-sort', 'descending')
    await expect(diameters(page)).toHaveText([
      '38–39 cm',
      '36–37 cm',
      '34–35 cm',
      '32–33 cm',
      '30–31 cm',
      'Kein ⌀',
    ])

    await header(page, 'Ausbeute').getByRole('button').click()
    await expect(header(page, 'Ausbeute')).toHaveAttribute('aria-sort', 'descending')
    await expect(header(page, 'Durchmesser')).not.toHaveAttribute('aria-sort')
    await expect(diameters(page).first()).toHaveText('38–39 cm')
    await header(page, 'Ausbeute').getByRole('button').click()
    await expect(header(page, 'Ausbeute')).toHaveAttribute('aria-sort', 'ascending')
    await expect(diameters(page).first()).toHaveText('32–33 cm')
    await expect(diameters(page).last()).toHaveText('Kein ⌀')
  })

  test('stacks each row on a narrow screen: the bar below the diameter, the other figures named', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await page.goto('/insights/')
    await signIn(page, 'K7QM4XHT9RDP')

    const row = card(page).getByRole('row', { name: /^32–33 cm/ })
    const top = async (locator: Locator) => (await locator.boundingBox())!.y
    expect(
      await top(row.getByRole('img', { name: 'Ausbeute 26,1 %', exact: true })),
    ).toBeGreaterThan(await top(row.getByRole('rowheader')))
    await expect(row.getByText('26,1 %', { exact: true })).toBeVisible()
    await expect(row.getByText('1 Stamm', { exact: true })).toBeVisible()
    await expect(
      card(page)
        .getByRole('row', { name: /^30–31 cm/ })
        .getByText('1 Stamm (1 nicht sägbar)', { exact: true }),
    ).toBeVisible()
    await expect(
      card(page)
        .getByRole('row', { name: /^Kein Durchmesser/ })
        .getByText('1 Stamm', { exact: true }),
    ).toBeVisible()
    await expect(row.getByText('14×14 je Stamm 1,0', { exact: true })).toBeVisible()
    await expect(row.getByText('10×14 je Stamm 0,0', { exact: true })).toBeVisible()
  })
})

// A mouse click on the middle of an element, for one that another element (a stretched link) lies over: `click` would refuse it
async function clickAt(page: Page, element: Locator) {
  await element.scrollIntoViewIfNeeded()
  const box = (await element.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

test.describe('dashboard: stems by diameter, layout', () => {
  const card = (page: Page) =>
    page.getByRole('region', { name: 'Stämme nach Mittendurchmesser', exact: true })

  test('opens the stem list from anywhere in a row with stems, and from the arrow; a row without stems is no link', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 800 })
    await page.goto('/insights/')
    await signIn(page, 'K7QM4XHT9RDP')

    // the arrow does not make a row higher than one without
    const height = async (name: RegExp) =>
      (await card(page).getByRole('row', { name }).boundingBox())!.height
    expect(await height(/^32–33 cm/)).toBe(await height(/^34–35 cm/))
    await expect(
      card(page)
        .getByRole('row', { name: /^34–35 cm/ })
        .getByRole('link'),
    ).toHaveCount(0)

    // a click on the bar, far from the arrow, follows the link of the row (the link lies over the bar)
    await clickAt(
      page,
      card(page)
        .getByRole('row', { name: /^32–33 cm/ })
        .getByRole('img', { name: 'Ausbeute 26,1 %', exact: true }),
    )
    await expect(page).toHaveURL(/\/insights\/stems\?Mittendurchmesser=32&Bearbeitet=yes$/)
    await expect(
      page.getByRole('button', { name: 'Mittendurchmesser: 32–33 cm', exact: true }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Bearbeitet: ja', exact: true })).toBeVisible()

    await page.goBack()
    await card(page)
      .getByRole('link', { name: 'Stämme ohne Durchmesser in der Stammliste zeigen' })
      .focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/insights\/stems\?Mittendurchmesser=none&Bearbeitet=yes$/)
    await expect(
      page.getByRole('button', { name: 'Mittendurchmesser: Nicht erfasst', exact: true }),
    ).toBeVisible()
  })

  test('makes the whole stacked row the click area, the arrow at the top right', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await page.goto('/insights/')
    await signIn(page, 'K7QM4XHT9RDP')

    const row = card(page).getByRole('row', { name: /^32–33 cm/ })
    const arrow = row.getByRole('link')
    const [rowBox, arrowBox, countBox] = await Promise.all([
      row.boundingBox(),
      arrow.boundingBox(),
      row.getByRole('img', { name: '1 Stamm', exact: true }).boundingBox(),
    ])
    expect(arrowBox!.x + arrowBox!.width).toBeGreaterThan(rowBox!.x + rowBox!.width - 20)
    expect(arrowBox!.x).toBeGreaterThan(countBox!.x)
    await clickAt(page, row.getByText('14×14 je Stamm 1,0', { exact: true }))
    await expect(page).toHaveURL(/\/insights\/stems\?Mittendurchmesser=32&Bearbeitet=yes$/)
  })

  test('shows the unsawable stems in brackets behind the count, the counts end on one edge', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 800 })
    await page.goto('/insights/')
    await signIn(page, 'K7QM4XHT9RDP')

    await expect(
      card(page).getByRole('columnheader', { name: 'Stämme (nicht sägbar)' }),
    ).toBeVisible()
    await expect(
      card(page).getByRole('img', { name: '1 Stamm, davon 1 nicht sägbar', exact: true }),
    ).toHaveText('1(1)', { useInnerText: true })
    const edges = await card(page)
      .getByRole('img', { name: /^\d+ (Stamm|Stämme)(,|$)/ })
      .evaluateAll((all) => all.map((element) => Math.round(element.getBoundingClientRect().right)))
    expect(edges.length).toBeGreaterThan(3)
    expect(new Set(edges).size).toBe(1)
  })

  test('is a table from 768px on with a bar of at least 80px, stacked below', async ({ page }) => {
    const row = () => card(page).getByRole('row', { name: /^32–33 cm/ })
    const bar = () => row().getByRole('img', { name: 'Ausbeute 26,1 %', exact: true })
    await page.setViewportSize({ width: 768, height: 800 })
    await page.goto('/insights/')
    await signIn(page, 'K7QM4XHT9RDP')

    expect((await bar().boundingBox())!.width).toBeGreaterThanOrEqual(80)
    // Every header is at most two lines (44 px) and its words do not break, sorted (bold) or not; they end on one edge
    const headings = card(page).locator('thead button')
    const bottoms: number[] = []
    for (const name of ['Durchmesser', 'Ausbeute', 'Stämme', 'Balken 14×14', 'Balken 10×14']) {
      await card(page).getByRole('columnheader', { name }).getByRole('button').click()
      const boxes = await headings.evaluateAll((all) =>
        all.map((button) => {
          const box = button.getBoundingClientRect()
          const words = [...button.querySelectorAll('span.block')].map(
            (span) => span.getBoundingClientRect().height,
          )
          return { height: box.height, bottom: Math.round(box.bottom), words }
        }),
      )
      for (const box of boxes) {
        expect(box.height).toBeLessThanOrEqual(44)
        for (const height of box.words) expect(height).toBeLessThanOrEqual(20)
      }
      bottoms.push(...boxes.map((box) => box.bottom))
    }
    expect(new Set(bottoms).size).toBe(1)
    await expect(card(page).getByText('je Stamm', { exact: true })).toHaveCount(2)
    await expect(card(page).getByRole('columnheader', { name: 'Durchmesser' })).toBeVisible()
    const rowTop = (await row().getByRole('rowheader').boundingBox())!.y
    expect(Math.abs((await bar().boundingBox())!.y - rowTop)).toBeLessThan(20)

    await page.setViewportSize({ width: 767, height: 800 })
    await expect(card(page).getByRole('columnheader', { name: 'Durchmesser' })).toBeVisible()
    expect((await bar().boundingBox())!.y).toBeGreaterThan(rowTop + 20)
  })
})

test.describe('dashboard: weekly charts', () => {
  test('the arrows scroll the weekly charts, each on its own', async ({ page }) => {
    // Sixteen weeks from 3 Aug: more columns than fit in a row
    const weeks = Array.from({ length: 16 }, (_, index) => ({
      week_start: new Date(Date.UTC(2026, 7, 3 + index * 7)).toISOString().slice(0, 10),
      large: 2 + (index % 5),
      small: index % 3,
      stems: 1 + (index % 2),
    }))
    await page.route('**/api/insights/dashboard', (route) =>
      route.fulfill({
        json: {
          ...dashboardFixture,
          sections: dashboardFixture.sections.map((section) =>
            section.type === 'weekly_stems' || section.type === 'weekly_beams'
              ? { ...section, weeks }
              : section,
          ),
        },
      }),
    )
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/insights/')
    await signIn(page, 'K7QM4XHT9RDP')
    await expect(page.locator('h1')).toHaveText('Dashboard')

    await expect(page.getByRole('button', { name: /: nach (links|rechts) scrollen$/ })).toHaveCount(
      4,
    )
    const arrow = (chart: string, side: 'links' | 'rechts') =>
      page.getByRole('button', { name: `${chart}: nach ${side} scrollen`, exact: true })
    await expect(arrow('Gesägte Balken pro Woche', 'rechts')).toBeDisabled()
    await expect(arrow('Bearbeitete Stämme pro Woche', 'rechts')).toBeDisabled()
    await arrow('Gesägte Balken pro Woche', 'links').click()
    await expect(arrow('Gesägte Balken pro Woche', 'rechts')).toBeEnabled()
    await expect(arrow('Bearbeitete Stämme pro Woche', 'rechts')).toBeDisabled()
    await expect(page.locator('[data-fade]')).toHaveCount(2)
  })
})
