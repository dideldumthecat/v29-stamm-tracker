import { onBeforeUnmount, ref } from 'vue'

/** Whether the window is narrower than Tailwind's `sm` (640 px), where the lists have the filter panel instead of the filter row. */
export function useNarrow() {
  // The optional call is for jsdom, which has no matchMedia
  const query = window.matchMedia?.('(max-width: 639.98px)')
  const narrow = ref(!!query?.matches)
  const update = () => (narrow.value = !!query.matches)
  query?.addEventListener('change', update)
  onBeforeUnmount(() => query?.removeEventListener('change', update))
  return narrow
}
