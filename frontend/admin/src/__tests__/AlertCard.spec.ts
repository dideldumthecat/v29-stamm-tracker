import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { TriangleAlertIcon } from '@lucide/vue'

import AlertCard from '@/components/AlertCard.vue'

describe('AlertCard', () => {
  const card = () =>
    mount(AlertCard, {
      props: {
        id: 'section-x',
        title: 'Titel',
        description: 'Beschreibung',
        icon: TriangleAlertIcon,
      },
      slots: { default: '<p class="content">Inhalt</p>' },
    })

  it('is named by its title, with the symbol in front, the description below and the content in the slot', () => {
    const wrapper = card()

    expect(wrapper.get('section').attributes('aria-labelledby')).toBe('section-x')
    expect(wrapper.get('h2#section-x').text()).toBe('Titel')
    expect(wrapper.get('h2 svg').attributes('aria-hidden')).toBe('true')
    expect(wrapper.get('h2 + p').text()).toBe('Beschreibung')
    expect(wrapper.get('.content').text()).toBe('Inhalt')
  })

  it('has the red frame', () => {
    expect(card().get('section').classes()).toContain('border-alert')
  })
})
