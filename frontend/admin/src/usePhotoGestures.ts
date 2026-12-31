import { ref, type Ref } from 'vue'

type Point = { x: number; y: number }

// Zoom steps of the buttons; the wheel and the pinch zoom smoothly in between.
const STEPS = [1, 1.5, 2, 3, 4]
const MAX = STEPS[STEPS.length - 1]
const DOUBLE_TAP_ZOOM = 2.5
const DOUBLE_TAP_MS = 300
// Pixels on the screen: how far a finger may wander in a tap, two taps may lie apart, and a swipe must travel.
const TAP_SLOP = 10
const DOUBLE_TAP_SLOP = 30
const SWIPE_X = 50
const SWIPE_DOWN = 80

/**
 * Zoom and pan of the photo in `viewport`, by mouse, wheel and touch. Fingers are read from pointer events:
 * the element needs `touch-action: none`, or the browser takes the gesture for itself.
 */
export function usePhotoGestures(
  viewport: Ref<HTMLElement | null>,
  image: Ref<HTMLElement | null>,
  on: { swipe: (step: 1 | -1) => void; swipeDown: () => void },
) {
  const zoom = ref(1)
  const pan = ref<Point>({ x: 0, y: 0 })

  function reset() {
    zoom.value = 1
    pan.value = { x: 0, y: 0 }
  }

  // How far the zoomed photo may be moved: until its edge meets the edge of the frame, never into empty space.
  function clamp(x: number, y: number, scale: number) {
    const frame = viewport.value
    const shown = image.value
    if (!frame || !shown) return { x: 0, y: 0 }
    const limitX = Math.max(0, (shown.offsetWidth * scale - frame.clientWidth) / 2)
    const limitY = Math.max(0, (shown.offsetHeight * scale - frame.clientHeight) / 2)
    return { x: Math.min(limitX, Math.max(-limitX, x)), y: Math.min(limitY, Math.max(-limitY, y)) }
  }

  // Zooms so that the point under `from` is under `to` afterwards, both measured from the center of the frame.
  function zoomTo(next: number, from: Point = { x: 0, y: 0 }, to: Point = from) {
    const scale = Math.min(MAX, Math.max(1, next))
    if (scale === 1) return reset()
    const ratio = scale / zoom.value
    pan.value = clamp(
      to.x - ratio * (from.x - pan.value.x),
      to.y - ratio * (from.y - pan.value.y),
      scale,
    )
    zoom.value = scale
  }

  function stepZoom(direction: 1 | -1) {
    const next =
      direction === 1
        ? STEPS.find((step) => step > zoom.value + 0.01)
        : [...STEPS].reverse().find((step) => step < zoom.value - 0.01)
    zoomTo(next ?? (direction === 1 ? MAX : 1))
  }

  // Pointer position measured from the center of the frame
  function fromCenter(event: MouseEvent) {
    const box = viewport.value!.getBoundingClientRect()
    return {
      x: event.clientX - box.left - box.width / 2,
      y: event.clientY - box.top - box.height / 2,
    }
  }

  function onWheel(event: WheelEvent) {
    zoomTo(zoom.value * (event.deltaY < 0 ? 1.15 : 1 / 1.15), fromCenter(event))
  }

  // Browsers also send `dblclick` after a double tap, which the fingers have handled already.
  let touched = false
  function onDoubleClick(event: MouseEvent) {
    if (!touched) zoomTo(zoom.value === 1 ? 2 : 1, fromCenter(event))
  }

  let drag: { x: number; y: number; from: Point } | undefined

  const fingers = new Map<number, Point>()
  // From the first finger down to the last one up. After a second finger it is neither a tap nor a swipe.
  let gesture = { start: { x: 0, y: 0 }, pinched: false }
  let lastTap: (Point & { time: number }) | undefined

  function onPointerDown(event: PointerEvent) {
    touched = event.pointerType === 'touch'
    if (touched) {
      const at = fromCenter(event)
      if (fingers.size === 0) gesture = { start: at, pinched: false }
      else gesture.pinched = true
      fingers.set(event.pointerId, at)
    } else {
      if (zoom.value === 1 || event.button !== 0) return
      drag = { x: event.clientX, y: event.clientY, from: pan.value }
    }
    viewport.value!.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event: PointerEvent) {
    if (fingers.has(event.pointerId)) return onFingerMove(event)
    if (!drag) return
    pan.value = clamp(
      drag.from.x + event.clientX - drag.x,
      drag.from.y + event.clientY - drag.y,
      zoom.value,
    )
  }

  // Each move is applied to the one before, so lifting a finger of a pinch does not make the photo jump.
  function onFingerMove(event: PointerEvent) {
    const [a, b] = [...fingers.values()]
    const previous = fingers.get(event.pointerId)!
    const at = fromCenter(event)
    fingers.set(event.pointerId, at)
    if (b) {
      const [c, d] = [...fingers.values()]
      const spread = Math.hypot(a.x - b.x, a.y - b.y)
      const ratio = spread ? Math.hypot(c.x - d.x, c.y - d.y) / spread : 1
      zoomTo(zoom.value * ratio, middle(a, b), middle(c, d))
    } else if (zoom.value > 1) {
      pan.value = clamp(
        pan.value.x + at.x - previous.x,
        pan.value.y + at.y - previous.y,
        zoom.value,
      )
    }
  }

  const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

  function onPointerUp(event: PointerEvent) {
    drag = undefined
    if (!fingers.delete(event.pointerId) || fingers.size > 0) return
    if (gesture.pinched || event.type === 'pointercancel') {
      lastTap = undefined
      return
    }
    const at = fromCenter(event)
    const dx = at.x - gesture.start.x
    const dy = at.y - gesture.start.y
    if (Math.hypot(dx, dy) < TAP_SLOP) return onTap(at, event.timeStamp)

    lastTap = undefined
    if (zoom.value > 1) return
    // Only clearly horizontal or clearly downward movements count.
    if (Math.abs(dx) >= SWIPE_X && Math.abs(dx) > 2 * Math.abs(dy)) on.swipe(dx < 0 ? 1 : -1)
    else if (dy >= SWIPE_DOWN && dy > 2 * Math.abs(dx)) on.swipeDown()
  }

  function onTap(at: Point, time: number) {
    const isDouble =
      lastTap &&
      time - lastTap.time <= DOUBLE_TAP_MS &&
      Math.hypot(at.x - lastTap.x, at.y - lastTap.y) <= DOUBLE_TAP_SLOP
    lastTap = isDouble ? undefined : { ...at, time }
    if (isDouble) zoomTo(zoom.value === 1 ? DOUBLE_TAP_ZOOM : 1, at)
  }

  return {
    zoom,
    pan,
    reset,
    stepZoom,
    onWheel,
    onDoubleClick,
    onPointerDown,
    onPointerMove,
    onPointerUp,
  }
}
