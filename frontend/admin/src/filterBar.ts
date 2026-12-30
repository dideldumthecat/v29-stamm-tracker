import { nextTick, ref, watch, type Ref } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'

import { useNarrow } from '@/useNarrow'

/**
 * What the filter bar and the chips of a list do together, for the lists of stems, beams and the activity: which pop-up is open,
 * opening one from a chip, and where the focus goes after a chip has been removed. The buttons are found by `data-filter`
 * (`FilterButton`), the chips by `data-chip` (`FilterChips`); "tags" is the field "Kennung".
 *
 * Below 640 px (`narrow`) the panel (`FilterPanel`) holds all filters and the button "Filter" of the results bar
 * (`data-filter-panel`) stands in for the field and the buttons of the filter row. Every filter change goes through `navigate`.
 */
export function useFilterBar(tagsField: Ref<HTMLInputElement | null>) {
  const route = useRoute()
  const router = useRouter()
  const openId = ref<string | null>(null)
  const narrow = useNarrow()
  // null: closed. `section`: what is expanded or focused on opening; `changed`: the panel has its history entry
  const panel = ref<{ section: string | null; changed: boolean } | null>(null)
  watch(narrow, (now) => !now && (panel.value = null))
  const panelButton = () => document.querySelector<HTMLElement>('[data-filter-panel]')
  const find = (attribute: 'filter' | 'chip', id: string) =>
    document.querySelector<HTMLElement>(`[data-${attribute}="${CSS.escape(id)}"]`)

  function setOpen(id: string, open: boolean) {
    if (open) openId.value = id
    else if (openId.value === id) openId.value = null
  }

  const openPanel = (section: string | null = null) => (panel.value = { section, changed: false })

  async function closePanel() {
    const section = panel.value?.section
    // Leaving a field applies what was typed (its `change`), before the panel takes it away
    ;(document.activeElement as HTMLElement | null)?.blur()
    panel.value = null
    await nextTick()
    const target = (section && find('chip', section)) || panelButton()
    target?.focus({ preventScroll: true })
  }

  /** A new filter. While the panel is open, its first change is one history entry and the further ones replace it. */
  function navigate(query: LocationQueryRaw, replace: boolean) {
    if (panel.value) {
      replace = panel.value.changed
      // A navigation to where the page already is adds no entry
      panel.value.changed ||= router.resolve({ query }).fullPath !== route.fullPath
    }
    return replace ? router.replace({ query }) : router.push({ query })
  }

  /** After "Filter zurücksetzen" in the bar, which then is gone; the page stays where it is. */
  const focusAfterReset = () => (panelButton() ?? tagsField.value)?.focus({ preventScroll: true })

  /** A click on a chip: the field takes the focus, any other filter opens its pop-up (the page scrolls to the button if need be). */
  function openFilter(id: string) {
    if (panelButton()) return void openPanel(id)
    if (id === 'tags') return tagsField.value?.focus()
    // The scroll padding of the page keeps the button clear of the header and the bar
    find('filter', id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    openId.value = id
  }

  // After a removal the focus goes to the chip that took its place, without one to the button of the filter (the field "Kennung").
  // The chips may be gone for a moment (the activity loads again): then `waitForList` holds the focus back until the view
  // calls `settle()` with the list back; if the chip is not there by then, the button gets the focus.
  let pending: { next?: string; id: string } | null = null
  function focusAfterRemove(chipIds: string[], id: string, waitForList = false) {
    pending = { next: chipIds[chipIds.indexOf(id) + 1], id }
    void nextTick(() => settle(!waitForList))
  }
  function settle(final = true) {
    if (!pending) return
    const { next, id } = pending
    const chip = next ? find('chip', next) : null
    if (next && !chip && !final) return
    pending = null
    const fallback = id === 'tags' ? tagsField.value : find('filter', id)
    ;(chip ?? panelButton() ?? fallback)?.focus()
  }

  return {
    openId,
    setOpen,
    openFilter,
    focusAfterRemove,
    settle,
    narrow,
    panel,
    openPanel,
    closePanel,
    navigate,
    focusAfterReset,
  }
}
