import { onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

/** Smaller movements add up until they reach this many pixels, so that jitter does not count as a direction. */
const MIN_MOVE = 8

/**
 * Whether a way back to the top is worth offering: the header is completely scrolled out of view and the last movement went up.
 * A scroll that comes with another page height or another route only sets the position to compare with.
 */
export function useScrollUp() {
  const scrolledUp = ref(false)
  let last = 0
  // 0: the next scroll event only sets the position
  let pageHeight = 0

  function update() {
    const height = document.documentElement.scrollHeight
    // Limited to the end of the page: the bounce beyond it (iOS) is no movement
    const y = Math.min(window.scrollY, height - window.innerHeight)
    if (height !== pageHeight) {
      pageHeight = height
      last = y
    } else if (Math.abs(y - last) >= MIN_MOVE) {
      scrolledUp.value = y < last
      last = y
    }
    // The measured height of the header (App.vue); 0 on a page without one
    const header = document.documentElement.style.getPropertyValue('--header-height')
    if (y <= (parseFloat(header) || 0)) scrolledUp.value = false
  }

  const route = useRoute()
  watch(
    () => route.fullPath,
    () => {
      scrolledUp.value = false
      pageHeight = 0
    },
  )

  window.addEventListener('scroll', update, { passive: true })
  onBeforeUnmount(() => window.removeEventListener('scroll', update))

  function scrollToTop() {
    // The optional call is for jsdom, which has no matchMedia
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    // Without `left` the horizontal position stays
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
  }

  return { scrolledUp, scrollToTop }
}
