import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createPinia, setActivePinia } from 'pinia'
import SyncButton from '@/components/SyncButton.vue'
import { useTimberItemStore } from '@/stores/timberItems'
import { holdSync } from './storeSetup'

function mountButton(props: { pendingCount: number; inverted?: boolean }) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/sync', name: 'sync', component: {} }],
  })
  return mount(SyncButton, { props, global: { plugins: [router] } })
}

describe('SyncButton', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it.each([false, true])(
    'spins the icon and says so while a sync runs (inverted: %s)',
    async (inverted) => {
      const wrapper = mountButton({ pendingCount: 2, inverted })
      const icon = () => wrapper.find('svg')
      expect(icon().classes()).not.toContain('animate-spin')
      expect(wrapper.attributes('aria-label')).toBe('Synchronisieren, 2 offene Einträge')

      const finishSync = holdSync()
      await wrapper.vm.$nextTick()
      expect(icon().classes()).toContain('animate-spin')
      expect(icon().classes()).toContain('motion-reduce:animate-none')
      expect(wrapper.attributes('aria-label')).toBe('Synchronisierung läuft, 2 offene Einträge')

      await finishSync()
      await wrapper.vm.$nextTick()
      expect(icon().classes()).not.toContain('animate-spin')
    },
  )

  it('counts down with the pending entries', async () => {
    const wrapper = mountButton({ pendingCount: 2 })
    await wrapper.setProps({ pendingCount: 1 })
    expect(wrapper.attributes('aria-label')).toContain('1 offene Einträge')
  })

  describe('with entries only on the device for more than 24 hours', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }))
    afterEach(() => vi.useRealTimers())

    // The clock of useNow is set on mount; the render with it follows on the next tick.
    async function overdueButton(inverted: boolean, ageHours: number) {
      vi.setSystemTime('2026-12-01T08:00:00.000Z')
      useTimberItemStore().createTimberItem(9)
      vi.setSystemTime(Date.parse('2026-12-01T08:00:00.000Z') + ageHours * 3_600_000)
      const wrapper = mountButton({ pendingCount: 1, inverted })
      await wrapper.vm.$nextTick()
      return wrapper
    }

    it('swaps the icon and turns the light button and its counter red', async () => {
      const wrapper = await overdueButton(false, 25)
      expect(wrapper.find('svg').classes()).toContain('lucide-clock-exclamation-point')
      expect(wrapper.classes()).toEqual(expect.arrayContaining(['border-alert', 'text-alert']))
      expect(wrapper.findAll('span span').slice(-1)[0]!.classes()).toContain('bg-alert')
      expect(wrapper.attributes('aria-label')).toBe(
        'Synchronisieren, 1 offene Einträge, länger nicht synchronisiert',
      )
    })

    it('turns only the counter red on the dark header', async () => {
      const wrapper = await overdueButton(true, 25)
      expect(wrapper.find('svg').classes()).toContain('lucide-clock-exclamation-point')
      expect(wrapper.classes()).toEqual(expect.arrayContaining(['border-paper', 'text-paper']))
      expect(wrapper.find('span span').classes()).toContain('bg-alert')
    })

    it('looks as before under 24 hours', async () => {
      const wrapper = await overdueButton(false, 23)
      expect(wrapper.find('svg').classes()).toContain('lucide-refresh-cw')
      expect(wrapper.classes()).toContain('border-ink')
      expect(wrapper.attributes('aria-label')).toBe('Synchronisieren, 1 offene Einträge')
    })
  })
})
