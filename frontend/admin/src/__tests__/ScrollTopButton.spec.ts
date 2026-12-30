import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import ScrollTopButton from '@/components/ScrollTopButton.vue'
import { mediaList } from './setup'

// jsdom does not lay anything out: window height, page height, header height and position are set by hand.
let y = 0
let height = 10_000

async function setup() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:path(.*)*', component: { render: () => null } }],
  })
  await router.push('/')
  const wrapper = mount(ScrollTopButton, {
    global: { plugins: [router], stubs: { teleport: true } },
  })
  const scroll = async (to: number) => {
    y = to
    window.dispatchEvent(new Event('scroll'))
    await nextTick()
  }
  const shown = () => wrapper.find('button[aria-label="Nach oben scrollen"]').exists()
  return { router, wrapper, scroll, shown }
}

enableAutoUnmount(afterEach)
beforeEach(() => {
  y = 0
  height = 10_000
  Object.defineProperty(window, 'scrollY', { get: () => y, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
  Object.defineProperty(document.documentElement, 'scrollHeight', {
    get: () => height,
    configurable: true,
  })
  document.documentElement.style.setProperty('--header-height', '72px')
  window.scrollTo = vi.fn()
})
afterEach(() => {
  document.documentElement.style.removeProperty('--header-height')
  vi.unstubAllGlobals()
})

describe('ScrollTopButton', () => {
  it('appears on scrolling up and hides on scrolling down', async () => {
    const { scroll, shown } = await setup()
    await scroll(5000)
    await scroll(6000)
    expect(shown()).toBe(false)
    await scroll(5900)
    expect(shown()).toBe(true)
    await scroll(6000)
    expect(shown()).toBe(false)
  })

  it('shows only once the header is out of view', async () => {
    const { scroll, shown } = await setup()
    await scroll(300)
    await scroll(73)
    expect(shown()).toBe(true)
    await scroll(60)
    expect(shown()).toBe(false)
    await scroll(40)
    expect(shown()).toBe(false)
  })

  it('appears on a page that scrolls only a little further than the header', async () => {
    height = 1000
    const { scroll, shown } = await setup()
    await scroll(100)
    await scroll(200)
    await scroll(90)
    expect(shown()).toBe(true)
  })

  it('ignores jitter but adds up slow movement', async () => {
    const { scroll, shown } = await setup()
    await scroll(5000)
    await scroll(4996)
    expect(shown()).toBe(false)
    await scroll(4992)
    expect(shown()).toBe(true)
    await scroll(4996)
    expect(shown()).toBe(true)
  })

  it('ignores the bounce at the end of the page', async () => {
    const { scroll, shown } = await setup()
    await scroll(8000)
    await scroll(9200)
    await scroll(9300)
    await scroll(9200)
    expect(shown()).toBe(false)
  })

  it('does not appear when the page height or the route moves the position', async () => {
    const { router, scroll, shown } = await setup()
    await scroll(8000)
    height = 6000
    await scroll(5200)
    expect(shown()).toBe(false)

    await scroll(5000)
    expect(shown()).toBe(true)
    await router.push('/?tags=1')
    expect(shown()).toBe(false)
    await scroll(4000)
    expect(shown()).toBe(false)
  })

  it.each([
    [false, 'smooth'],
    [true, 'auto'],
  ])('scrolls to the top on a click, reduced motion %s: %s', async (reduced, behavior) => {
    vi.stubGlobal('matchMedia', () => mediaList(reduced))
    const { wrapper, scroll } = await setup()
    await scroll(5000)
    await scroll(4000)
    await wrapper.get('button').trigger('click')
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior })
  })
})
