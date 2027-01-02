<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId, useTemplateRef, watch } from 'vue'
import { ArrowUpRightIcon, InfoIcon } from '@lucide/vue'

import InfoPopover from '@/components/InfoPopover.vue'
import SponsorshipIcon from '@/components/SponsorshipIcon.vue'
import { DONATION_URL } from '@/donation'

const props = defineProps<{ name: string }>()

const open = ref(false)
const nameId = useId()
const nameElement = useTemplateRef('nameElement')

// A wrapped text keeps the full width it was offered: set the name to its longest line, so the badge ends there.
function fit() {
  const element = nameElement.value
  if (!element) return
  element.style.width = ''
  const range = document.createRange()
  range.selectNodeContents(element)
  // One rectangle per line; jsdom has none
  const lines = [...(range.getClientRects?.() ?? [])]
  if (lines.length > 1) {
    element.style.width = `${Math.ceil(Math.max(...lines.map((line) => line.width)))}px`
  }
}

onMounted(() => {
  fit()
  window.addEventListener('resize', fit)
  void document.fonts?.ready.then(fit)
})
onBeforeUnmount(() => window.removeEventListener('resize', fit))
watch(
  () => props.name,
  () => void nextTick(fit),
)
</script>

<template>
  <InfoPopover
    v-model:open="open"
    button-label="Erklärung zur Stammpatenschaft anzeigen"
    :aria-describedby="nameId"
    class="flex max-w-[min(360px,100%)] items-center gap-2.5 rounded-xl border border-ink bg-paper py-2.5 pr-4 pl-3 text-left"
  >
    <template #trigger>
      <SponsorshipIcon :size="40" class="shrink-0" aria-hidden="true" />
      <span class="min-w-0">
        <span class="flex items-center gap-1 text-caption font-bold text-mute">
          Stammpatenschaft
          <InfoIcon :size="16" aria-hidden="true" />
        </span>
        <span :id="nameId" ref="nameElement" class="block text-label wrap-anywhere text-ink">{{
          name
        }}</span>
      </span>
    </template>
    <p class="text-sm">
      Eine Stammpatenschaft ist eine Spende von 50 € für das Projekt. Den Stamm wählt V29 aus,
      Eigentumsrechte entstehen nicht.
    </p>
    <a
      v-if="DONATION_URL"
      :href="DONATION_URL"
      target="_blank"
      rel="noopener"
      class="mt-3 inline-flex items-center gap-1.5 text-sm underline"
    >
      Zum Spendenformular
      <ArrowUpRightIcon :size="16" aria-hidden="true" />
    </a>
  </InfoPopover>
</template>
