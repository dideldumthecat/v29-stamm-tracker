/**
 * The collision padding of pop-ups: `gap` px from the edges of the window, at the sides at least the safe area (notch and rounded
 * corners of a phone in landscape, main.css).
 */
export function popupPadding(gap = 8) {
  const style = getComputedStyle(document.documentElement)
  const side = (name: string) => Math.max(gap, parseFloat(style.getPropertyValue(name)) || 0)
  return { top: gap, bottom: gap, left: side('--inset-left'), right: side('--inset-right') }
}
