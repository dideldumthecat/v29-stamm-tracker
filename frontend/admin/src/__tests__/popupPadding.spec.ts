import { afterEach, describe, expect, it } from 'vitest'

import { popupPadding } from '@/popupPadding'

describe('the collision padding of pop-ups', () => {
  afterEach(() => document.documentElement.removeAttribute('style'))

  it('is the same on every side without a safe area', () => {
    expect(popupPadding()).toEqual({ top: 8, bottom: 8, left: 8, right: 8 })
  })

  it('keeps out of the safe area at the sides', () => {
    document.documentElement.style.setProperty('--inset-left', '47px')
    document.documentElement.style.setProperty('--inset-right', '3px')
    expect(popupPadding()).toEqual({ top: 8, bottom: 8, left: 47, right: 8 })
  })
})
