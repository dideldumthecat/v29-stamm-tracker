<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, onBeforeUnmount, ref, useId, useTemplateRef } from 'vue'
import { MinusIcon, PlusIcon, XIcon } from '@lucide/vue'

import type { FilterChip } from '@/listFilters'
import { useTagsField } from '@/tagsField'

/**
 * All filters of a list below 640 px: a sheet from the bottom over the dimmed page (Reka UI Dialog). The field "Kennung" first,
 * then one section per filter (native `details` of one name: one open at a time), its content as the slot. Filters act at once,
 * the button at the bottom only closes. `section` is the filter a chip has opened the panel with ("tags": the field).
 * The sheet follows the visual viewport, so that the keyboard of iOS, which lies over the page, covers neither the field nor
 * the buttons.
 */
const props = defineProps<{
  section: string | null
  filters: { id: string; name: string }[]
  chips: FilterChip[]
  tags: string
  /** "38 Stämme"; null while no count is known. */
  count: string | null
  canReset: boolean
}>()
const emit = defineEmits<{ close: []; reset: []; tags: [tags: string, replace: boolean] }>()

const id = useId()
const content = useTemplateRef<InstanceType<typeof DialogContent>>('content')
const field = useTemplateRef<HTMLInputElement>('field')
const list = useTemplateRef<HTMLElement>('list')
const { tagsInput, onTagsInput, applyTagsNow, clearTags, resetTagsInput } = useTagsField({
  current: () => props.tags,
  apply: (tags, replace) => emit('tags', tags, replace),
  field,
})
function reset() {
  resetTagsInput()
  emit('reset')
}

/** The value of an active filter: its chip without the name. */
const summaries = computed(() =>
  Object.fromEntries(props.chips.map((chip) => [chip.id, chip.text.slice(chip.name.length + 2)])),
)

// Puts the section a chip asked for at the top of the list of filters. Only the list scrolls (`scrollIntoView` would move
// the page too). It stays there while sizes change (content, keyboard), until the panel is used.
let observer: ResizeObserver | undefined
const release = () => observer?.disconnect()
function pin(section: HTMLElement) {
  const scroller = list.value!
  const align = () =>
    (scroller.scrollTop +=
      section.getBoundingClientRect().top - scroller.getBoundingClientRect().top)
  align()
  // The guard is for jsdom, which has no ResizeObserver
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(align)
  observer.observe(section)
  observer.observe(scroller)
}
onBeforeUnmount(release)

// The keyboard only comes up for the field if the chip of the "Kennung" asked for it
function focusStart(event: Event) {
  event.preventDefault()
  const sheet: HTMLElement = content.value!.$el
  if (props.section === 'tags') return field.value?.focus()
  const section = sheet.querySelector<HTMLElement>(
    `[data-section="${CSS.escape(props.section ?? '')}"]`,
  )
  if (!section) return sheet.focus()
  section.querySelector('summary')!.focus({ preventScroll: true })
  pin(section)
}

const viewport = window.visualViewport
const frame = ref<{ top: string; height: string }>()
function follow() {
  frame.value = { top: `${viewport!.offsetTop}px`, height: `${viewport!.height}px` }
  const focused = document.activeElement
  if (focused instanceof HTMLInputElement) focused.scrollIntoView?.({ block: 'nearest' })
}
if (viewport) {
  follow()
  viewport.addEventListener('resize', follow)
  viewport.addEventListener('scroll', follow)
}
onBeforeUnmount(() => {
  viewport?.removeEventListener('resize', follow)
  viewport?.removeEventListener('scroll', follow)
})
</script>

<template>
  <DialogRoot :open="true" @update:open="$emit('close')">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-70 bg-ink/50" />
      <DialogContent
        ref="content"
        class="[pointer-events:none]! fixed inset-x-0 top-0 z-70 flex h-dvh flex-col justify-end pt-12 outline-none"
        :style="frame"
        :aria-describedby="undefined"
        @open-auto-focus="focusStart"
        @pointerdown="release"
        @keydown="release"
        @wheel="release"
        @close-auto-focus.prevent
      >
        <div
          class="pointer-events-auto flex min-h-0 flex-1 flex-col rounded-t-2xl bg-paper text-base text-ink"
        >
          <div
            class="flex items-center justify-between border-b border-line py-2 pr-[max(0.5rem,var(--inset-right))] pl-(--gutter-left)"
          >
            <DialogTitle class="text-xl font-bold">Filter</DialogTitle>
            <DialogClose
              class="flex size-11 items-center justify-center rounded-lg"
              aria-label="Schließen"
            >
              <XIcon aria-hidden="true" />
            </DialogClose>
          </div>
          <div
            ref="list"
            class="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-(--gutter-right) pl-(--gutter-left)"
          >
            <div class="border-b border-soft py-3">
              <label :for="id" class="font-bold">Kennung</label>
              <span class="relative mt-1.5 flex">
                <input
                  :id="id"
                  ref="field"
                  v-model="tagsInput"
                  type="text"
                  autocomplete="off"
                  enterkeyhint="search"
                  placeholder="z. B. 104, 100-120 oder 104-A"
                  class="h-11 w-full rounded-lg border-2 px-3 pr-11 text-base placeholder:text-dim"
                  :class="tags ? 'border-ink' : 'border-dim'"
                  @input="onTagsInput"
                  @keydown.enter="applyTagsNow"
                  @change="applyTagsNow"
                />
                <button
                  v-if="tagsInput"
                  type="button"
                  class="absolute top-0 right-0 flex size-11 items-center justify-center rounded-lg"
                  aria-label="Kennung leeren"
                  @mousedown.prevent
                  @click="clearTags"
                >
                  <XIcon :size="18" aria-hidden="true" />
                </button>
              </span>
            </div>
            <details
              v-for="filter in filters"
              :key="filter.id"
              :name="id"
              :data-section="filter.id"
              :open="filter.id === section"
              class="group border-b border-soft"
            >
              <summary class="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2">
                <span :class="summaries[filter.id] && 'font-bold'">{{ filter.name }}</span>
                <span class="min-w-0 flex-1 truncate text-right text-sm text-mute">{{
                  summaries[filter.id]
                }}</span>
                <PlusIcon :size="20" class="flex-none group-open:hidden" aria-hidden="true" />
                <MinusIcon
                  :size="20"
                  class="hidden flex-none group-open:block"
                  aria-hidden="true"
                />
              </summary>
              <!-- The rows of the filters are 40 px high in the pop-ups; here they are touch targets -->
              <div class="pb-2 [&_label:has(>input[type=checkbox],>input[type=radio])]:min-h-11">
                <slot :id="filter.id" />
              </div>
            </details>
          </div>
          <div
            class="flex flex-col gap-1 border-t border-line pt-3 pr-(--gutter-right) pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-(--gutter-left)"
          >
            <button
              type="button"
              class="h-12 rounded-lg bg-ink font-bold text-paper"
              @click="$emit('close')"
            >
              {{ count === null ? 'Anzeigen' : `${count} anzeigen` }}
            </button>
            <button
              type="button"
              class="h-11 rounded-lg underline disabled:text-dim disabled:no-underline"
              :disabled="!canReset"
              @click="reset"
            >
              Filter zurücksetzen
            </button>
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
