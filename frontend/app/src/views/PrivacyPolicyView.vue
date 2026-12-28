<script setup lang="ts">
import { useRouter } from 'vue-router'
import { ArrowLeftIcon } from '@lucide/vue'
import PrivacyPolicyText from '@v29/shared/PrivacyPolicyText.vue'

const router = useRouter()

// Back to where the link was; a page opened directly has nothing to go back to.
function goBack() {
  if (router.options.history.state.back) router.back()
  else void router.push({ name: 'start' })
}
</script>

<template>
  <div class="flex min-h-0 flex-col overflow-y-auto">
    <header class="flex h-header shrink-0 items-center gap-3 border-b-2 border-ink px-gutter">
      <button
        type="button"
        class="flex size-11 shrink-0 items-center justify-center rounded-lg border-2 border-current"
        aria-label="Zurück"
        @click="goBack"
      >
        <ArrowLeftIcon :size="22" aria-hidden="true" />
      </button>
      <h1 class="min-w-0 flex-1 text-center text-xl font-bold wrap-break-word hyphens-auto">
        Datenschutzerklärung
      </h1>
      <span class="w-11 shrink-0"></span>
    </header>

    <PrivacyPolicyText class="py-6 px-gutter text-lg leading-copy" />
  </div>
</template>
