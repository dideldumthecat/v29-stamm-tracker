import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'

type Size = { width: number; height: number }

const INSET = 12
const BUTTON = 44

/**
 * Where a button of 44 px sits in the bottom right corner of the zoomed and moved photo, as distances from the right and
 * bottom edge of the frame around it. The photo is centered in the frame; where its corner lies outside, the button stays
 * in the corner of the frame.
 */
export function cornerInset(frame: Size, photo: Size, zoom: number, pan: { x: number; y: number }) {
  const distance = (room: number, length: number, offset: number) => {
    // Not measured yet
    if (!length) return INSET
    const gap = Math.max(0, (room - length * zoom) / 2 - offset)
    return Math.min(gap, Math.max(0, room - BUTTON - 2 * INSET)) + INSET
  }
  return {
    right: distance(frame.width, photo.width, pan.x),
    bottom: distance(frame.height, photo.height, pan.y),
  }
}

/** `cornerInset` as a style, measured again when the frame or the photo changes its size (loading, rotation, another photo). */
export function useImageCorner(
  frame: Ref<HTMLElement | null>,
  photo: Ref<HTMLElement | null>,
  zoom: Ref<number>,
  pan: Ref<{ x: number; y: number }>,
) {
  const sizes = ref({ frame: { width: 0, height: 0 }, photo: { width: 0, height: 0 } })
  const measure = () =>
    (sizes.value = {
      frame: {
        width: frame.value?.clientWidth ?? 0,
        height: frame.value?.clientHeight ?? 0,
      },
      photo: {
        width: photo.value?.offsetWidth ?? 0,
        height: photo.value?.offsetHeight ?? 0,
      },
    })

  // The guard is for jsdom, which has no ResizeObserver
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
  watch(
    [frame, photo],
    (elements) => {
      observer?.disconnect()
      for (const element of elements) if (element) observer?.observe(element)
      measure()
    },
    { flush: 'post' },
  )
  onBeforeUnmount(() => observer?.disconnect())

  return computed(() => {
    const { right, bottom } = cornerInset(
      sizes.value.frame,
      sizes.value.photo,
      zoom.value,
      pan.value,
    )
    return { right: `${right}px`, bottom: `${bottom}px` }
  })
}
