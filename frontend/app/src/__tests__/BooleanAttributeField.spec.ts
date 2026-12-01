import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import BooleanAttributeField from '@/components/BooleanAttributeField.vue'
import { useTimberItemStore } from '@/stores/timberItems'

// The fixture has one boolean attribute; item 789 has it recorded as true (by Alex Beispiel, 14.10.).
function setup(tagNumber: number | null) {
  const store = useTimberItemStore()
  const attribute = store.attributes.find((candidate) => candidate.type === 'boolean')!
  const recorded = tagNumber ? store.findByTagNumber(tagNumber)?.values[attribute.id] : undefined
  const wrapper = mount(BooleanAttributeField, {
    props: {
      userName: useTimberItemStore().userName,
      attribute,
      recorded,
      modelValue: undefined as boolean | undefined,
      // Like v-model in the parent: write the emitted value back.
      'onUpdate:modelValue': (value: boolean | undefined) =>
        wrapper.setProps({ modelValue: value }),
    },
  })
  return { wrapper, attribute }
}

describe('BooleanAttributeField', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    // Fixed "today", so that the times of the recordings read the same on every day.
    vi.setSystemTime(new Date(2026, 11, 1, 12, 0))
  })
  afterEach(() => vi.useRealTimers())

  it('toggles the draft by tapping the button', async () => {
    const { wrapper } = setup(null)
    const button = wrapper.find('button[aria-pressed]')
    expect(button.attributes('aria-pressed')).toBe('false')

    await button.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[true]])
    expect(button.attributes('aria-pressed')).toBe('true')

    await button.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[true], [false]])
    expect(button.attributes('aria-pressed')).toBe('false')
  })

  it('locks a recorded value and unlocks it with the pencil', async () => {
    const { wrapper, attribute } = setup(789)
    expect(wrapper.find('button[aria-pressed]').exists()).toBe(false)
    expect(wrapper.text()).toMatch(/14\.10\., \d{2}:\d{2} · Alex Beispiel/)

    await wrapper.find(`button[aria-label="${attribute.name} ändern"]`).trigger('click')
    const button = wrapper.find('button[aria-pressed]')
    // Starts from the recorded value, so one tap turns it off.
    expect(button.attributes('aria-pressed')).toBe('true')
    await button.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })

  it('shows the description locked and unlocked', () => {
    for (const tagNumber of [789, null]) {
      const { wrapper, attribute } = setup(tagNumber)
      expect(attribute.description).not.toBe('')
      expect(wrapper.text()).toContain(attribute.description)
    }
  })

  it('does not lock an item without a recorded value', () => {
    const { wrapper } = setup(456)
    expect(wrapper.find('button[aria-pressed]').exists()).toBe(true)
  })

  it('marks an inactive attribute and drops the pencil', () => {
    const store = useTimberItemStore()
    const attribute = store.attributes.find((candidate) => candidate.type === 'boolean')!
    const wrapper = mount(BooleanAttributeField, {
      props: {
        userName: useTimberItemStore().userName,
        attribute: { ...attribute, active: false },
        readonly: true,
        recorded: store.findByTagNumber(789)?.values[attribute.id],
      },
    })
    expect(wrapper.text()).toContain('deaktiviert')
    expect(wrapper.find('button').exists()).toBe(false)
  })
})
