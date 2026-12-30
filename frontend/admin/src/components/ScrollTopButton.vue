<script setup lang="ts">
import { ArrowUpIcon } from '@lucide/vue'

import { useScrollUp } from '@/scrollUp'

const { scrolledUp, scrollToTop } = useScrollUp()
</script>

<template>
  <!-- In the body: #app is a size container, which some browsers take as the frame of fixed elements -->
  <Teleport to="body">
    <!-- z-30: below the header with its menu (z-50), pop-ups (z-40) and dialogs (z-70) -->
    <button
      v-if="scrolledUp"
      type="button"
      class="fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 mr-5.5 flex size-11 items-center justify-center rounded-lg border-2 border-ink bg-paper not-short:hidden"
      aria-label="Nach oben scrollen"
      @click="scrollToTop"
    >
      <ArrowUpIcon :size="22" aria-hidden="true" />
    </button>
  </Teleport>
</template>
