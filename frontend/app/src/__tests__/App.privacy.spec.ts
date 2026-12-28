import { describe, it, expect, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { createWebHistory } from 'vue-router'
import { signedOut } from './storeSetup'
import { mountAt, setupApp } from './appSetup'

vi.mock('virtual:pwa-register/vue', () => import('./appMocks').then((mocks) => mocks.pwaRegister))
vi.mock('@/composables/useUpdateCheck', () =>
  import('./appMocks').then((mocks) => mocks.updateCheck),
)

const LINK = 'a[href="/privacy-policy"]'

describe('privacy policy', () => {
  setupApp()

  it('opens from the sign-in form and returns with the typed code', async () => {
    await signedOut()
    // Web history: only it knows whether there is a page to go back to.
    const { wrapper, router } = await mountAt('/', createWebHistory())
    await router.replace('/')
    await flushPromises()
    await wrapper.get('input').setValue('K7QM4')

    await wrapper.get(LINK).trigger('click')
    await vi.waitFor(() => expect(wrapper.find('h1').text()).toBe('Datenschutzerklärung'))
    expect(wrapper.text()).toContain('1. Verantwortlicher')

    await wrapper.get('button[aria-label="Schließen"]').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('start'))
    await flushPromises()
    expect(wrapper.get('input').element.value).toBe('K7QM-4')
  })

  it('returns to the help page it was opened from', async () => {
    const { wrapper, router } = await mountAt('/', createWebHistory())
    await router.replace('/')
    await router.push('/help')
    await flushPromises()

    await wrapper.get(LINK).trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('privacy-policy'))
    await flushPromises()
    await wrapper.get('button[aria-label="Schließen"]').trigger('click')

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('help'))
  })

  it('closes to the start screen when opened directly', async () => {
    const { wrapper, router } = await mountAt('/privacy-policy')
    await wrapper.get('button[aria-label="Schließen"]').trigger('click')

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('start'))
  })
})
