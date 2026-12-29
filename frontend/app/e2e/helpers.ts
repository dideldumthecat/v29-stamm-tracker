import { type Page } from '@playwright/test'

// "Gesägt" and the answer "Mehrere Balken" in its dialog: one way to beams; puts A and B into the draft.
export async function splitIntoBeams(page: Page) {
  await page.getByRole('button', { name: 'Gesägt', exact: true }).click()
  await page.getByRole('button', { name: 'Ja, mehrere Balken', exact: true }).click()
}

// The screen changes before the write to the device is through; a reload (`goto`) in between would lose the change.
// A write transaction queued now only starts after the earlier ones are committed, so waiting for it waits for them.
export const writesDone = (page: Page) =>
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

export const SIGNED_OUT = () => localStorage.setItem('fake-api', 'signed-out')

// In-app navigation: no reload, so the tests do not depend on the device storage (see the reload test in photos.spec.ts).
export async function openStem(page: Page, digits: string) {
  for (const digit of digits) {
    await page.getByRole('button', { name: digit, exact: true }).click()
  }
  await page.getByRole('button', { name: /öffnen/i }).click()
}

export const syncLink = (page: Page, count: number) =>
  page.getByRole('link', { name: `Synchronisieren, ${count} offene Einträge` })
