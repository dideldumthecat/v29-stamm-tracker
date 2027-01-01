import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

import { user } from '../auth'
import PhotoGallery from '../components/PhotoGallery.vue'
import { cornerInset } from '../useImageCorner'

const photo = (id: string) => ({ id, taken_at: '2026-10-31T10:00:00Z' })
const close = vi.fn()

// jsdom cannot decode images: the chosen file passes through as it is.
vi.mock('@v29/shared/photo', () => ({ compressPhoto: async (file: Blob) => file }))

enableAutoUnmount(afterEach)
beforeEach(() => {
  close.mockClear()
  // jsdom has neither modal dialogs nor pointer capture, and no layout: a 400 px frame filled by the photo
  HTMLDialogElement.prototype.close = close
  HTMLElement.prototype.setPointerCapture = () => {}
  for (const size of ['clientWidth', 'clientHeight'])
    vi.spyOn(Element.prototype, size as 'clientWidth', 'get').mockReturnValue(400)
  for (const size of ['offsetWidth', 'offsetHeight'])
    vi.spyOn(HTMLElement.prototype, size as 'offsetWidth', 'get').mockReturnValue(400)
})
afterEach(() => void vi.restoreAllMocks())

function open(count = 3) {
  const wrapper = mount(PhotoGallery, {
    props: {
      photos: ['a', 'b', 'c'].slice(0, count).map(photo),
      tag: '104',
      missing: new Set<string>(),
      index: 1 % count,
      'onUpdate:index': (index: number) => void wrapper.setProps({ index }),
    },
  })
  const stage = wrapper.get('img').element.parentElement!
  // The frame has its corner at 0/0 here, so the positions are those from its center.
  async function finger(type: string, x: number, y: number, pointerId = 1) {
    stage.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId,
        pointerType: 'touch',
        clientX: x,
        clientY: y,
      }),
    )
    await wrapper.vm.$nextTick()
  }
  async function stroke(dx: number, dy: number) {
    await finger('pointerdown', 0, 0)
    await finger('pointermove', dx, dy)
    await finger('pointerup', dx, dy)
  }
  async function tap(x = 0, y = 0) {
    await finger('pointerdown', x, y)
    await finger('pointerup', x, y)
  }
  const percent = () => wrapper.get('button[aria-label^="Zoom"]').text()
  const transform = () => wrapper.get('img').element.style.transform
  return { wrapper, finger, stroke, tap, percent, transform, index: () => wrapper.props('index') }
}

describe('photo gallery, touch', () => {
  it('zooms around the fingers with a pinch, moves with them and stops at 400 %', async () => {
    const { finger, percent, transform } = open()
    await finger('pointerdown', 0, 0, 1)
    await finger('pointerdown', 100, 0, 2)
    await finger('pointermove', 200, 0, 2)
    expect(percent()).toBe('200 %')
    expect(transform()).toBe('translate(0px) scale(2)')

    // both fingers 30 px down, the distance unchanged in the end
    await finger('pointermove', 0, 30, 1)
    await finger('pointermove', 200, 30, 2)
    expect(percent()).toBe('200 %')
    expect(transform()).toContain('30px) scale(2)')

    await finger('pointermove', 2000, 30, 2)
    expect(percent()).toBe('400 %')
  })

  it('does not jump, swipe or tap when the fingers of a pinch are lifted', async () => {
    const { finger, tap, percent, transform, index } = open()
    await finger('pointerdown', 0, 0, 1)
    await finger('pointerdown', 100, 0, 2)
    await finger('pointermove', 200, 0, 2)
    const before = transform()
    await finger('pointerup', 200, 0, 2)
    await finger('pointermove', 0, 0, 1)
    expect(transform()).toBe(before)
    await finger('pointerup', 0, 0, 1)
    await tap()
    expect(percent()).toBe('200 %')
    expect(index()).toBe(1)
    expect(close).not.toHaveBeenCalled()
  })

  it('toggles 250 % with a double tap, once even if the browser adds a dblclick', async () => {
    const { wrapper, tap, percent, transform } = open()
    await tap(40, 0)
    expect(percent()).toBe('100 %')
    await tap(40, 0)
    await wrapper.get('img').trigger('dblclick')
    expect(percent()).toBe('250 %')
    expect(transform()).toBe('translate(-60px) scale(2.5)')

    await tap()
    await tap()
    expect(percent()).toBe('100 %')
  })

  it('pans a zoomed photo up to its edge and does not swipe', async () => {
    const { wrapper, stroke, transform, index } = open()
    await wrapper.get('button[aria-label="Vergrößern"]').trigger('click')
    await stroke(-300, 0)
    expect(transform()).toBe('translate(-100px) scale(1.5)')
    await stroke(0, 300)
    expect(index()).toBe(1)
    expect(close).not.toHaveBeenCalled()
  })

  it('swipes to the next and previous photo at 100 %, and down to close', async () => {
    const { stroke, index } = open()
    await stroke(-80, 10)
    expect(index()).toBe(2)
    await stroke(80, -10)
    expect(index()).toBe(1)
    await stroke(10, 120)
    expect(close).toHaveBeenCalledOnce()
  })

  it('ignores small, diagonal and upward movements', async () => {
    const { stroke, index } = open()
    await stroke(-30, 0)
    await stroke(-90, 70)
    await stroke(0, -150)
    expect(index()).toBe(1)
    expect(close).not.toHaveBeenCalled()
  })

  it('has no thumbnails for a single photo and stays on it when swiped', async () => {
    const { wrapper, stroke, index } = open(1)
    expect(wrapper.findAll('button[aria-pressed]')).toHaveLength(0)
    await stroke(-80, 0)
    await stroke(80, 0)
    expect(index()).toBe(0)
    await stroke(0, 120)
    expect(close).toHaveBeenCalledOnce()
  })
})

describe('photo gallery, download', () => {
  const frame = { width: 400, height: 600 }
  const landscape = { width: 400, height: 300 }
  const portrait = { width: 300, height: 600 }
  const still = { x: 0, y: 0 }

  it('sits in the bottom right corner of the photo', () => {
    expect(cornerInset(frame, landscape, 1, still)).toEqual({ right: 12, bottom: 162 })
    expect(cornerInset(frame, portrait, 1, still)).toEqual({ right: 62, bottom: 12 })
  })

  it('follows the corner when the photo is moved inwards', () => {
    expect(cornerInset(frame, landscape, 1.5, { x: -100, y: 0 })).toEqual({
      right: 12,
      bottom: 87,
    })
    expect(cornerInset(frame, portrait, 2, { x: -150, y: 0 })).toEqual({ right: 62, bottom: 12 })
  })

  it('stays in the corner of the frame when the corner of the photo is outside', () => {
    expect(cornerInset(frame, landscape, 4, { x: 100, y: 100 })).toEqual({ right: 12, bottom: 12 })
  })

  it('stays inside the frame and waits in its corner until the photo is measured', () => {
    expect(cornerInset(frame, landscape, 1, { x: -900, y: 0 }).right).toBe(344)
    expect(cornerInset(frame, { width: 0, height: 0 }, 1, still)).toEqual({ right: 12, bottom: 12 })
  })

  it('is offered for an uploaded photo only', async () => {
    const { wrapper } = open()
    expect(wrapper.get('a[aria-label="Herunterladen"]').attributes('download')).toBe('00104-2.jpg')
    await wrapper.setProps({ missing: new Set(['b']) })
    expect(wrapper.find('[aria-label="Herunterladen"]').exists()).toBe(false)
  })
})

describe('photo gallery, thumbnails', () => {
  it('scrolls the strip to the active one: at once on opening, smoothly on a change', async () => {
    const scrollTo = vi.fn()
    HTMLElement.prototype.scrollTo = scrollTo
    // Thumbnails of 88 px side by side in the 400 px frame of the tests
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const position = this.getAttribute('aria-label')?.match(/^Foto (\d)$/)?.[1]
      return new DOMRect(position ? (Number(position) - 1) * 96 : 0, 0, position ? 88 : 400, 66)
    })
    const { wrapper } = open()
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 96 - 156, behavior: 'instant' })

    await wrapper.setProps({ index: 2 })
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 192 - 156, behavior: 'smooth' })
  })
})

describe('photo gallery, replacing and deleting', () => {
  let status = 204
  const fetch = vi.fn(async () => new Response(null, { status }))
  beforeEach(() => {
    status = 204
    fetch.mockClear()
    vi.stubGlobal('fetch', fetch)
    user.value = { id: 'u', name: 'Ada', role: 'admin' }
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    user.value = undefined
  })

  // The dialogs are rendered into the gallery's dialog element, outside the component's own tree.
  async function answer(text: string) {
    await flushPromises()
    const buttons = [...document.querySelectorAll('[role=alertdialog] button')]
    await new DOMWrapper(buttons.find((button) => button.textContent?.trim() === text)!).trigger(
      'click',
    )
    await flushPromises()
  }
  const attached = () => {
    const opened = open()
    document.body.append(opened.wrapper.element)
    return opened.wrapper
  }

  it('is offered to administrators only', () => {
    user.value = null
    const { wrapper } = open()
    expect(wrapper.find('[aria-label="Foto löschen"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Foto ersetzen"]').exists()).toBe(false)
  })

  it('deletes after the confirmation only', async () => {
    const wrapper = attached()
    await wrapper.get('[aria-label="Foto löschen"]').trigger('click')
    await answer('Abbrechen')
    expect(fetch).not.toHaveBeenCalled()

    await wrapper.get('[aria-label="Foto löschen"]').trigger('click')
    await answer('Löschen')
    expect(fetch).toHaveBeenCalledWith(
      '/api/admin/photos/b',
      expect.objectContaining({ method: 'DELETE' }),
    )
    expect(wrapper.emitted('deleted')).toHaveLength(1)
  })

  it('replaces the file and loads the new one in the page and the thumbnails', async () => {
    const wrapper = attached()
    const input = wrapper.get('input[type=file]')
    Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'neu.jpg')] })
    await input.trigger('change')
    await answer('Ersetzen')

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect([url, init.method]).toEqual(['/api/admin/photos/b', 'POST'])
    expect((init.body as FormData).get('file')).toBeInstanceOf(File)
    const sources = wrapper.findAll('img').map((img) => img.attributes('src'))
    expect(sources.filter((src) => src?.startsWith('/api/photos/b?r='))).toHaveLength(2)
    expect(sources).not.toContain('/api/photos/b?r=0')
  })

  it('says so if it fails', async () => {
    status = 500
    const wrapper = attached()
    await wrapper.get('[aria-label="Foto löschen"]').trigger('click')
    await answer('Löschen')
    expect(wrapper.get('[role=status]').text()).toBe('Das Foto konnte nicht gelöscht werden.')
    expect(wrapper.emitted('deleted')).toBeUndefined()
  })
})
