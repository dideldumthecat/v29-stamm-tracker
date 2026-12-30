import { afterEach, describe, expect, it, vi } from 'vitest'

import { dropIndex, useReorder } from '@/reorder'

// Five items of 100 px: their middles lie at 50, 150, 250, 350 and 450
const middles = [50, 150, 250, 350, 450]

describe('the place of a dragged item', () => {
  it('stays where it was while the pointer has not passed a neighbour', () => {
    expect(dropIndex(middles, 2, 250)).toBe(2)
    expect(dropIndex(middles, 2, 200)).toBe(2)
    expect(dropIndex(middles, 2, 300)).toBe(2)
  })

  it('moves down with the middle of the item passing the middle of the next', () => {
    expect(dropIndex(middles, 0, 160)).toBe(1)
    expect(dropIndex(middles, 0, 270)).toBe(2)
    expect(dropIndex(middles, 0, 5000)).toBe(4)
  })

  it('moves up the same way, and stops at the first place', () => {
    expect(dropIndex(middles, 3, 240)).toBe(2)
    expect(dropIndex(middles, 3, 100)).toBe(1)
    expect(dropIndex(middles, 3, -300)).toBe(0)
  })
})

describe('the page scrolling near the top edge while dragging', () => {
  afterEach(() => {
    window.dispatchEvent(new Event('pointercancel'))
    document.documentElement.style.removeProperty('--header-offset')
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  /** How far one frame scrolls while the pointer rests at `clientY`. */
  function scrolled(clientY: number) {
    let frame: FrameRequestCallback = () => {}
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frame = callback
      return 0
    })
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    const event = { button: 0, clientY, preventDefault: () => {} } as PointerEvent
    useReorder(() => {}).start(event, 0, () => [document.createElement('li')])
    frame(0)
    return scrollBy.mock.calls[0]?.[1] ?? 0
  }

  it('starts at the top of the window without a header', () => {
    expect(scrolled(40)).toBe(-10)
  })

  it('leaves the page where it is below the zone', () => {
    expect(scrolled(112)).toBe(0)
  })

  it('starts at the lower edge of the header, with the same zone and speed', () => {
    document.documentElement.style.setProperty('--header-offset', '72px')
    expect(scrolled(112)).toBe(-10)
  })

  it('is no faster on the header than at its lower edge', () => {
    document.documentElement.style.setProperty('--header-offset', '72px')
    expect(scrolled(72)).toBe(-20)
    expect(scrolled(0)).toBe(-20)
  })

  it('ends 80 px below the header', () => {
    document.documentElement.style.setProperty('--header-offset', '72px')
    expect(scrolled(152)).toBe(0)
  })
})
