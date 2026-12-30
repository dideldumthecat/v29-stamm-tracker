<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { XIcon } from '@lucide/vue'

import FilterChips from '@/components/FilterChips.vue'
import type { FilterChip } from '@/listFilters'
import { useSizeVariable } from '@/sizeVariable'

/**
 * The bar with the number of hits, the chips of the active filters behind it, "Filter zurücksetzen" (only with a filter) and a slot at
 * the right (the arrows of the stem list) and a slot `status` for a short message beside the count (the chips' place; the attributes use it). It sticks below the header (from lg on, below it the header scrolls away) over the whole
 * width of the window with the grey page background, above the content (z-20) and below the header (z-50). The chips take the width
 * between the count and the button and wrap: two lines of 26 px chips with a 4 px gap fit into min-h-15 (60 px) with 2 px padding, the bar
 * grows from the third line on. Below 640 px the bar is a wrapping row: the count and the slot `end` share the first
 * line (the count wraps before the arrows do; a wide button moves to a line of its own), the chips and the button go below. Without a
 * chip and without the slot `end` the status stays beside the count. Its height goes into the scroll
 * padding of the page (`--sticky-bar-height`, main.css), so that a focused element does not end up behind it. The buttons in the bar
 * themselves lie in that zone, so they take it out with a negative scroll margin (as the buttons of the table head do): otherwise
 * focusing or clicking one would scroll the page.
 */
defineProps<{ text: string; chips: FilterChip[]; canReset: boolean }>()
defineEmits<{ open: [id: string]; remove: [id: string]; reset: [] }>()

const bar = useTemplateRef<HTMLElement>('bar')
useSizeVariable(bar, '--sticky-bar-height', 'height')
</script>

<template>
  <div
    ref="bar"
    role="region"
    aria-label="Ergebnisse"
    class="sticky top-0 left-0 z-20 w-[100cqw] bg-desk lg:top-[var(--header-height,0px)] [&_button]:scroll-mt-[calc((var(--sticky-bar-height,0px)+var(--table-head-height,0px)+8px)*-1)]"
  >
    <div
      class="page-column flex min-h-15 flex-wrap items-center gap-x-4 gap-y-2 py-0.5 max-sm:py-2 sm:grid sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-y-1"
    >
      <p
        v-if="text"
        class="text-lg font-bold"
        :class="{ 'max-sm:flex-[1_1_6rem]': chips.length || $slots.end }"
      >
        {{ text }}
      </p>
      <div
        class="min-w-0 sm:col-start-2"
        :class="
          chips.length || $slots.end
            ? 'max-sm:order-1 max-sm:w-full max-sm:empty:hidden'
            : 'max-sm:flex-1'
        "
      >
        <FilterChips
          :chips="chips"
          @open="$emit('open', $event)"
          @remove="$emit('remove', $event)"
        />
        <slot name="status" />
      </div>
      <div class="flex items-center gap-4 justify-self-end max-sm:contents sm:col-start-3">
        <button
          v-if="canReset"
          type="button"
          class="flex h-11 items-center gap-2 rounded-lg px-2 text-base whitespace-nowrap text-ink underline active:bg-ink active:text-paper max-sm:order-1 max-sm:-mr-2 max-sm:ml-auto [&:has(+:empty)]:-mr-2"
          @click="$emit('reset')"
        >
          <XIcon :size="18" aria-hidden="true" />
          Filter zurücksetzen
        </button>
        <div class="ml-auto empty:hidden sm:contents">
          <slot name="end" />
        </div>
      </div>
    </div>
  </div>
</template>
