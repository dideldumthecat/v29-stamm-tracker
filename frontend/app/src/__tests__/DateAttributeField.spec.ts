import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import DateAttributeField from '@/components/DateAttributeField.vue'
import { useTimberItemStore } from '@/stores/timberItems'

// Item 123 has Lieferdatum 2026-09-28 recorded (by Kerstin, 02.10.); item 456 has nothing.
function setup(tagNumber: number) {
  const store = useTimberItemStore()
  const attribute = store.attributes.find((candidate) => candidate.type === 'date')!
  const wrapper = mount(DateAttributeField, {
    props: {
      userName: useTimberItemStore().userName,
      attribute,
      recorded: store.findByTagNumber(tagNumber)?.values[attribute.id],
      modelValue: undefined as string | undefined,
      'onUpdate:modelValue': (value: string | undefined) => wrapper.setProps({ modelValue: value }),
    },
  })
  return { wrapper, attribute }
}

describe('DateAttributeField', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    // Fixed "today", so that the times of the recordings read the same on every day.
    vi.setSystemTime(new Date(2026, 11, 1, 12, 0))
  })
  afterEach(() => vi.useRealTimers())

  it('passes the picked date to the draft in contract format', async () => {
    const { wrapper } = setup(456)
    const input = wrapper.find('input[type="date"]')
    await input.setValue('2026-09-08')
    expect(wrapper.emitted('update:modelValue')).toEqual([['2026-09-08']])
    expect((input.element as HTMLInputElement).value).toBe('2026-09-08')
  })

  it('locks a recorded date as TT.MM.JJJJ and unlocks it with the pencil', async () => {
    const { wrapper, attribute } = setup(123)
    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.text()).toContain('28.09.2026')
    expect(wrapper.text()).toMatch(/02\.10\., \d{2}:\d{2} · Kerstin/)

    await wrapper.find(`button[aria-label="${attribute.name} ändern"]`).trigger('click')
    // The input itself uses the contract format; only the locked display is TT.MM.JJJJ.
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('2026-09-28')
  })

  it('shows the description in every state: empty, editing, locked, read-only', async () => {
    const empty = setup(456)
    expect(empty.wrapper.text()).toContain(empty.attribute.description)

    const { wrapper, attribute } = setup(123)
    expect(wrapper.text()).toContain(attribute.description)
    await wrapper.find(`button[aria-label="${attribute.name} ändern"]`).trigger('click')
    expect(wrapper.text()).toContain(attribute.description)

    const recorded = useTimberItemStore().findByTagNumber(123)?.values[attribute.id]
    const readonly = mount(DateAttributeField, {
      props: { userName: useTimberItemStore().userName, attribute, recorded, readonly: true },
    })
    expect(readonly.text()).toContain(attribute.description)
  })

  it('marks an inactive attribute – the hint comes from AttributeField', () => {
    const store = useTimberItemStore()
    const attribute = store.attributes.find((candidate) => candidate.type === 'date')!
    const props = { attribute, recorded: store.findByTagNumber(123)?.values[attribute.id] }
    expect(
      mount(DateAttributeField, {
        props: { ...props, userName: useTimberItemStore().userName },
      }).text(),
    ).not.toContain('deaktiviert')

    // Read-only on a split stem: no pencil, but not marked inactive.
    const split = mount(DateAttributeField, {
      props: { userName: useTimberItemStore().userName, ...props, readonly: true },
    })
    expect(split.text()).not.toContain('deaktiviert')
    expect(split.find('button').exists()).toBe(false)

    const inactive = { ...props, attribute: { ...attribute, active: false }, readonly: true }
    expect(
      mount(DateAttributeField, {
        props: { ...inactive, userName: useTimberItemStore().userName },
      }).text(),
    ).toContain('deaktiviert')
  })
})
