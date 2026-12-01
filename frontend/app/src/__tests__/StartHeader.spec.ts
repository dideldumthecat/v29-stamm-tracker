import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createPinia, setActivePinia } from 'pinia'
import StartHeader from '@/components/StartHeader.vue'
import { save } from '@/persistence/database'
import { useTimberItemStore } from '@/stores/timberItems'

const mountHeader = () =>
  mount(StartHeader, {
    global: {
      plugins: [
        createRouter({
          history: createMemoryHistory(),
          routes: [
            { path: '/sync', name: 'sync', component: {} },
            { path: '/help', name: 'help', component: {} },
          ],
        }),
      ],
    },
  })

describe('StartHeader', () => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-11-25T12:00:00Z'))
    await save({ lastSyncedAt: '2026-11-25T11:55:00.000Z' })
    await useTimberItemStore().load()
  })
  afterEach(() => vi.useRealTimers())

  it('shows how long ago the data was loaded and keeps it current every minute', async () => {
    const wrapper = mountHeader()
    await wrapper.vm.$nextTick()
    const stand = () => wrapper.get('p').text()
    expect(stand()).toBe('Stand der Daten: vor 5 Min.')

    vi.advanceTimersByTime(60_000)
    await wrapper.vm.$nextTick()
    expect(stand()).toBe('Stand der Daten: vor 6 Min.')
    wrapper.unmount()
  })

  it('runs one timer for all pages that show a relative time, and none when they are gone', () => {
    const first = mountHeader()
    const second = mountHeader()
    expect(vi.getTimerCount()).toBe(1)

    first.unmount()
    expect(vi.getTimerCount()).toBe(1)
    second.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
