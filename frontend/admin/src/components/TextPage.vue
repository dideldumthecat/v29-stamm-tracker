<script setup lang="ts">
import PageHeader from '@/components/PageHeader.vue'

/** A centred column of readable width for running text: heading and text are left-aligned. */
defineProps<{ title: string }>()
</script>

<template>
  <main class="page-column content-top pb-8">
    <div class="mx-auto max-w-[65ch]">
      <PageHeader :title="title" class="wrap-break-word hyphens-auto" />
      <slot />
    </div>
  </main>
</template>
